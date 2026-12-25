import { createHash, randomUUID } from "node:crypto";
import type { ValidatedFile } from "../documents";
import { matchScore } from "../matchScore";
import type * as realStore from "../requirementStore";
import type {
  Assessment,
  Decision,
  Requirement,
  Resume,
  Role,
  StoredFile,
} from "../requirementTypes";

type MockData = {
  requirements: Requirement[];
  resumes: (Resume & { hash: string })[];
  files: Map<string, Buffer>;
};

/** A small one-page PDF, so the sample resumes can be opened. */
function samplePdf(lines: string[]) {
  const text = lines
    .map((line) => `(${line.replace(/[\\()]/g, "\\$&")}) Tj T*`)
    .join("\n");
  const stream = `BT /F1 13 Tf 22 TL 60 770 Td\n${text}\nET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = objects.map((body, index) => {
    const offset = pdf.length;
    pdf += `${index + 1} 0 obj\n${body}\nendobj\n`;
    return String(offset).padStart(10, "0");
  });
  const start = pdf.length;
  pdf += `xref\n0 6\n0000000000 65535 f \n${offsets.map((offset) => `${offset} 00000 n \n`).join("")}`;
  pdf += `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${start}\n%%EOF`;
  return Buffer.from(pdf, "latin1");
}

const daysAgo = (days: number) =>
  new Date(Date.now() - days * 24 * 60 * 60 * 1_000).toISOString();

function createSampleData(): MockData {
  const data: MockData = { requirements: [], resumes: [], files: new Map() };

  function addRequirement(
    input: Pick<Requirement, "company" | "contact_name" | "description" | "roles"> & {
      days: number;
      status?: Requirement["status"];
    },
  ) {
    const { days, status = "open", ...rest } = input;
    const requirement: Requirement = {
      ...rest,
      id: randomUUID(),
      contact_email: "hiring@example.com",
      files: [],
      source: "client",
      status,
      created_at: daysAgo(days),
    };
    data.requirements.push(requirement);
    return requirement;
  }

  function addResume(
    requirement: Requirement,
    name: string,
    role: Role,
    // One letter per requirement: m = met, p = partial, x = missing.
    marks: string,
    years: number,
    decision: Decision = "new",
  ) {
    const id = randomUUID();
    const content = samplePdf([
      name,
      `${role.title}, ${years} years of experience`,
      "Sample resume for the requirements panel.",
    ]);
    const file: StoredFile = {
      path: `${requirement.id}/resumes/${id}.pdf`,
      filename: `${name.replace(/ /g, "_")}_Resume.pdf`,
      kind: "pdf",
      size: content.length,
    };
    const assessments = role.requirements.map((item, index): Assessment => {
      const mark = marks[index];
      if (mark === "m") {
        return { ...item, status: "met", evidence: "Covered in the two most recent roles." };
      }
      return mark === "p"
        ? { ...item, status: "partial", evidence: "Mentioned once, without depth or dates." }
        : { ...item, status: "missing", evidence: "Not mentioned in the resume." };
    });
    const texts = (status: Assessment["status"]) =>
      assessments.filter((item) => item.status === status).map((item) => item.text);

    data.files.set(file.path, content);
    data.resumes.push({
      id,
      requirement_id: requirement.id,
      file,
      hash: createHash("sha256").update(content).digest("hex"),
      status: "done",
      score: matchScore(assessments),
      analysis: {
        candidate: {
          name,
          email: `${name.toLowerCase().replace(/ /g, ".")}@example.com`,
          phone: null,
          location: "Bengaluru",
          current_title: role.title,
          years_experience: years,
        },
        role_title: role.title,
        assessments,
        summary: `${years} years of experience, with ${texts("met").length} of ${assessments.length} requirements clearly shown.`,
        strengths: texts("met").slice(0, 3),
        concerns: [...texts("missing"), ...texts("partial")].slice(0, 3),
        interview_questions: [...texts("missing"), ...texts("partial"), ...texts("met")]
          .slice(0, 3)
          .map((text) => `Tell us about your experience with: ${text}`),
      },
      error: null,
      decision,
      created_at: daysAgo(1),
    });
  }

  const soc: Role = {
    title: "Senior SOC Analyst",
    location: "Bengaluru",
    employment_type: "Full time",
    experience: "5+ years",
    summary:
      "Leads alert triage and incident response on a 24x7 security team. Improves detection rules and mentors junior analysts.",
    requirements: [
      { text: "5+ years in a security operations centre", importance: "must" },
      { text: "Splunk or Microsoft Sentinel", importance: "must" },
      { text: "Incident response and escalation", importance: "must" },
      { text: "Writing and tuning detection rules", importance: "must" },
      { text: "GCIH, CySA+ or similar certification", importance: "nice" },
      { text: "Python or PowerShell scripting", importance: "nice" },
    ],
  };
  const socRequirement = addRequirement({
    company: "Northwind Bank (sample)",
    contact_name: "Sample Contact",
    description:
      "Senior SOC Analyst\n\nWe need an experienced analyst to lead triage and incident response for our 24x7 security team in Bengaluru.",
    roles: [soc],
    days: 2,
  });
  addResume(socRequirement, "Asha Rao", soc, "mmmmpm", 7, "shortlisted");
  addResume(socRequirement, "Vikram Nair", soc, "mmmpxm", 6);
  addResume(socRequirement, "Meera Joshi", soc, "pmmxmx", 4);
  addResume(socRequirement, "Rohan Das", soc, "xppxxm", 2, "rejected");

  const fullStack: Role = {
    title: "Full Stack Developer",
    location: "Remote",
    employment_type: "Contract",
    experience: "4+ years",
    summary: "Builds customer-facing features across a React and Node.js product.",
    requirements: [
      { text: "4+ years of web development", importance: "must" },
      { text: "React and TypeScript", importance: "must" },
      { text: "Node.js APIs", importance: "must" },
      { text: "AWS", importance: "nice" },
    ],
  };
  const qa: Role = {
    title: "QA Engineer",
    location: "Remote",
    employment_type: "Contract",
    experience: "3+ years",
    summary: "Owns automated testing for the same product.",
    requirements: [
      { text: "3+ years in software testing", importance: "must" },
      { text: "Playwright or Cypress", importance: "must" },
      { text: "API testing", importance: "nice" },
    ],
  };
  const productRequirement = addRequirement({
    company: "Lumen Retail (sample)",
    contact_name: "Sample Contact",
    description:
      "Product team hiring\n\nWe are looking for a Full Stack Developer and a QA Engineer on contract. Both roles are remote.",
    roles: [fullStack, qa],
    days: 5,
  });
  addResume(productRequirement, "Karan Mehta", fullStack, "mmmp", 6);
  addResume(productRequirement, "Sara Thomas", qa, "mpm", 4);

  addRequirement({
    company: "Harbor Health (sample)",
    contact_name: "Sample Contact",
    description:
      "GRC Consultant\n\nWe need a consultant to run our ISO 27001 programme, complete risk assessments and prepare teams for audit.",
    roles: null,
    days: 0,
  });
  addRequirement({
    company: "Atlas Logistics (sample)",
    contact_name: "Sample Contact",
    description: "Penetration Tester\n\nThis role has been filled.",
    roles: null,
    days: 30,
    status: "closed",
  });

  return data;
}

// Pages and API routes are bundled separately, so they share data through the
// global object. It is rebuilt each time the dev server restarts.
const globalData = globalThis as typeof globalThis & { __auxgensMockPanel?: MockData };
const data = () => (globalData.__auxgensMockPanel ??= createSampleData());

function saveFile(directory: string, file: ValidatedFile): StoredFile {
  const path = `${directory}/${randomUUID()}.${file.kind}`;
  data().files.set(path, file.content);
  return { path, filename: file.filename, kind: file.kind, size: file.size };
}

const publicResume = ({ hash: _hash, ...resume }: MockData["resumes"][number]): Resume =>
  resume;

/** In-memory stand-in with the same functions as requirementStore. */
export const mockStore: Omit<typeof realStore, "storeIsConfigured"> = {
  async downloadFile(file) {
    const content = data().files.get(file.path);
    if (!content) throw new Error("Sample file not found.");
    return content;
  },

  async createRequirement(input) {
    const id = randomUUID();
    const requirement: Requirement = {
      id,
      company: input.company,
      contact_name: input.contactName,
      contact_email: input.contactEmail,
      description: input.description,
      files: input.files.map((file) => saveFile(`${id}/jd`, file)),
      source: input.source,
      status: "open",
      roles: null,
      created_at: new Date().toISOString(),
    };
    data().requirements.push(requirement);
    return requirement;
  },

  async listRequirements() {
    return data()
      .requirements.map(({ description: _description, ...requirement }) => ({
        ...requirement,
        resumes: data()
          .resumes.filter((resume) => resume.requirement_id === requirement.id)
          .map(({ score, decision }) => ({ score, decision })),
      }))
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  },

  async getRequirement(id) {
    return data().requirements.find((item) => item.id === id) ?? null;
  },

  async updateRequirement(id, changes) {
    const requirement = data().requirements.find((item) => item.id === id);
    return requirement ? Object.assign(requirement, changes) : null;
  },

  async deleteRequirement({ id }) {
    const store = data();
    store.requirements = store.requirements.filter((item) => item.id !== id);
    store.resumes = store.resumes.filter((item) => item.requirement_id !== id);
    for (const path of store.files.keys()) {
      if (path.startsWith(`${id}/`)) store.files.delete(path);
    }
  },

  async listResumes(requirementId) {
    return data()
      .resumes.filter((item) => item.requirement_id === requirementId)
      .map(publicResume);
  },

  async getResume(requirementId, resumeId) {
    const resume = data().resumes.find(
      (item) => item.id === resumeId && item.requirement_id === requirementId,
    );
    return resume ? publicResume(resume) : null;
  },

  async createResume(requirementId, file) {
    const hash = createHash("sha256").update(file.content).digest("hex");
    const isDuplicate = data().resumes.some(
      (item) => item.requirement_id === requirementId && item.hash === hash,
    );
    if (isDuplicate) return null;
    const resume: MockData["resumes"][number] = {
      id: randomUUID(),
      requirement_id: requirementId,
      file: saveFile(`${requirementId}/resumes`, file),
      hash,
      status: "pending",
      score: null,
      analysis: null,
      error: null,
      decision: "new",
      created_at: new Date().toISOString(),
    };
    data().resumes.push(resume);
    return publicResume(resume);
  },

  async updateResume(id, changes) {
    const resume = data().resumes.find((item) => item.id === id);
    return resume ? publicResume(Object.assign(resume, changes)) : null;
  },

  async deleteResume({ id, file }) {
    const store = data();
    store.resumes = store.resumes.filter((item) => item.id !== id);
    store.files.delete(file.path);
  },
};

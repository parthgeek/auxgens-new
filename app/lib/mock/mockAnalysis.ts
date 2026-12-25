import type {
  Assessment,
  Requirement,
  ResumeAnalysis,
  Role,
  StoredFile,
} from "../requirementTypes";

const pause = () => new Promise((resolve) => setTimeout(resolve, 1_200));

function nameFromFile(filename: string) {
  return filename
    .replace(/\.[^.]+$/, "")
    .replace(/[_\-.]+/g, " ")
    .replace(/\b(resume|cv|profile|updated|final)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

export async function mockRoles(requirement: Requirement): Promise<Role[]> {
  await pause();
  const firstLine = requirement.description.split("\n")[0].trim();
  const title = requirement.files[0]
    ? nameFromFile(requirement.files[0].filename)
    : firstLine;
  return [
    {
      title: title && title.length <= 80 ? title : "Sample role",
      location: "Remote",
      employment_type: "Full time",
      experience: "4+ years",
      summary: "Sample summary. The real one is written from the job description.",
      requirements: [
        { text: "4+ years of relevant experience", importance: "must" },
        { text: "Core technical skills for the role", importance: "must" },
        { text: "Experience working with clients", importance: "must" },
        { text: "Clear written communication", importance: "must" },
        { text: "Relevant certification", importance: "nice" },
        { text: "Experience leading a team", importance: "nice" },
      ],
    },
  ];
}

const sampleEvidence: Record<Assessment["status"], string> = {
  met: "Sample evidence: shown clearly in a recent role.",
  partial: "Sample evidence: related work is mentioned, without detail.",
  missing: "Sample evidence: nothing in the resume covers this.",
};

/** Invented results that stay the same for the same file name. */
export async function mockResumeAnalysis(
  roles: Role[],
  file: StoredFile,
): Promise<ResumeAnalysis> {
  await pause();
  let seed = 7;
  for (const character of file.filename) {
    seed = (seed * 31 + character.charCodeAt(0)) >>> 0;
  }
  const next = () => {
    seed = (seed * 1_664_525 + 1_013_904_223) >>> 0;
    return seed / 2 ** 32;
  };

  const role = roles[Math.floor(next() * roles.length)];
  const strength = 0.25 + next() * 0.65;
  const assessments = role.requirements.map((requirement) => {
    const roll = next();
    const status =
      roll < strength ? "met" : roll < strength + 0.2 ? "partial" : "missing";
    return { ...requirement, status, evidence: sampleEvidence[status] } as Assessment;
  });
  const texts = (status: Assessment["status"]) =>
    assessments.filter((item) => item.status === status).map((item) => item.text);

  return {
    candidate: {
      name: nameFromFile(file.filename) || "Sample candidate",
      email: "candidate@example.com",
      phone: null,
      location: "Pune",
      current_title: role.title,
      years_experience: 2 + Math.floor(next() * 10),
    },
    role_title: role.title,
    assessments,
    summary: `Sample result, not based on the file. Meets ${texts("met").length} of ${assessments.length} requirements for ${role.title}.`,
    strengths: texts("met").slice(0, 3),
    concerns: texts("missing").slice(0, 3),
    interview_questions: [...texts("missing"), ...texts("partial"), ...texts("met")]
      .slice(0, 3)
      .map((text) => `Tell us about your experience with: ${text}`),
  };
}

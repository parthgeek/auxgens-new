import { createHash, randomUUID } from "node:crypto";
import { acceptedFileTypes } from "@/app/submit-requirement/requirementConfig";
import type { ValidatedFile } from "./documents";
import type {
  Requirement,
  RequirementListItem,
  Resume,
  StoredFile,
} from "./requirementTypes";

const bucket = "requirement-documents";
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const resumeColumns =
  "id,requirement_id,file,status,score,analysis,error,decision,created_at";

class StoreError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

// Only the service-role key will do: these tables hold personal data and are
// closed to the public anon key.
function storeConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return url && key ? { url, key } : null;
}

export function storeIsConfigured() {
  return storeConfig() !== null;
}

async function request(path: string, options: RequestInit = {}) {
  const config = storeConfig();
  if (!config) {
    throw new StoreError(503, "Supabase is not configured.");
  }
  const response = await fetch(`${config.url}${path}`, {
    ...options,
    headers: {
      apikey: config.key,
      Authorization: `Bearer ${config.key}`,
      "Content-Type": "application/json",
      ...options.headers,
    },
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) {
    throw new StoreError(
      response.status,
      `Supabase ${options.method ?? "GET"} ${path.split("?")[0]} failed (${response.status}): ${await response.text()}`,
    );
  }
  return response;
}

async function rows<T>(path: string, options: RequestInit = {}) {
  const response = await request(`/rest/v1/${path}`, {
    ...options,
    headers: { Prefer: "return=representation" },
  });
  return (await response.json()) as T[];
}

/* Files */

async function uploadFile(directory: string, file: ValidatedFile): Promise<StoredFile> {
  const path = `${directory}/${randomUUID()}${acceptedFileTypes[file.kind].extensions[0]}`;
  await request(`/storage/v1/object/${bucket}/${path}`, {
    method: "POST",
    headers: { "Content-Type": file.contentType },
    body: new Uint8Array(file.content),
  });
  return { path, filename: file.filename, kind: file.kind, size: file.size };
}

export async function downloadFile(file: StoredFile): Promise<Buffer> {
  const response = await request(
    `/storage/v1/object/authenticated/${bucket}/${file.path}`,
  );
  return Buffer.from(await response.arrayBuffer());
}

async function removeFiles(files: StoredFile[]) {
  if (files.length === 0) return;
  await request(`/storage/v1/object/${bucket}`, {
    method: "DELETE",
    body: JSON.stringify({ prefixes: files.map((file) => file.path) }),
  });
}

/** Clean-up after another failure: log a problem rather than hide the first one. */
async function discardFiles(files: StoredFile[]) {
  try {
    await removeFiles(files);
  } catch (error) {
    console.error("Could not remove orphaned requirement files:", error);
  }
}

/* Requirements */

export async function createRequirement(input: {
  company: string;
  contactName: string | null;
  contactEmail: string | null;
  description: string;
  files: ValidatedFile[];
  source: Requirement["source"];
}) {
  const id = randomUUID();
  const stored: StoredFile[] = [];
  try {
    for (const file of input.files) {
      stored.push(await uploadFile(`${id}/jd`, file));
    }
    const [created] = await rows<Requirement>("job_requirements", {
      method: "POST",
      body: JSON.stringify({
        id,
        company: input.company,
        contact_name: input.contactName,
        contact_email: input.contactEmail,
        description: input.description,
        files: stored,
        source: input.source,
      }),
    });
    return created;
  } catch (error) {
    await discardFiles(stored);
    throw error;
  }
}

export function listRequirements() {
  return rows<RequirementListItem>(
    "job_requirements?select=id,company,contact_name,contact_email,files,source,status,roles,created_at,resumes:requirement_resumes(score,decision)&order=created_at.desc",
  );
}

export async function getRequirement(id: string) {
  if (!uuidPattern.test(id)) return null;
  const [found] = await rows<Requirement>(`job_requirements?id=eq.${id}&select=*`);
  return found ?? null;
}

export async function updateRequirement(
  id: string,
  changes: Partial<Pick<Requirement, "status" | "roles">>,
) {
  if (!uuidPattern.test(id)) return null;
  const [updated] = await rows<Requirement>(`job_requirements?id=eq.${id}`, {
    method: "PATCH",
    body: JSON.stringify(changes),
  });
  return updated ?? null;
}

export async function deleteRequirement(requirement: Requirement) {
  const resumes = await listResumes(requirement.id);
  // Files first: if this fails the rows remain and the delete can be retried.
  await removeFiles([...requirement.files, ...resumes.map((resume) => resume.file)]);
  await rows(`job_requirements?id=eq.${requirement.id}`, { method: "DELETE" });
}

/* Resumes */

export function listResumes(requirementId: string) {
  return rows<Resume>(
    `requirement_resumes?requirement_id=eq.${requirementId}&select=${resumeColumns}&order=created_at.asc`,
  );
}

export async function getResume(requirementId: string, resumeId: string) {
  if (!uuidPattern.test(requirementId) || !uuidPattern.test(resumeId)) return null;
  const [found] = await rows<Resume>(
    `requirement_resumes?id=eq.${resumeId}&requirement_id=eq.${requirementId}&select=${resumeColumns}`,
  );
  return found ?? null;
}

/** Returns null when the same file was already uploaded to this requirement. */
export async function createResume(requirementId: string, file: ValidatedFile) {
  const stored = await uploadFile(`${requirementId}/resumes`, file);
  try {
    const [created] = await rows<Resume>(
      `requirement_resumes?select=${resumeColumns}`,
      {
        method: "POST",
        body: JSON.stringify({
          requirement_id: requirementId,
          file: stored,
          content_hash: createHash("sha256").update(file.content).digest("hex"),
        }),
      },
    );
    return created;
  } catch (error) {
    await discardFiles([stored]);
    // 23505 is a unique violation; PostgREST also uses 409 for other conflicts.
    if (
      error instanceof StoreError &&
      error.status === 409 &&
      error.message.includes("23505")
    ) {
      return null;
    }
    throw error;
  }
}

export async function updateResume(
  id: string,
  changes: Partial<Pick<Resume, "status" | "score" | "analysis" | "error" | "decision">>,
): Promise<Resume | null> {
  const [updated] = await rows<Resume>(
    `requirement_resumes?id=eq.${id}&select=${resumeColumns}`,
    { method: "PATCH", body: JSON.stringify(changes) },
  );
  return updated ?? null;
}

export async function deleteResume(resume: Resume) {
  await removeFiles([resume.file]);
  await rows(`requirement_resumes?id=eq.${resume.id}`, { method: "DELETE" });
}

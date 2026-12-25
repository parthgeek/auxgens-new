import type { AcceptedFileKind } from "@/app/submit-requirement/requirementConfig";

/** Types shared by the server routes and the /view-requirements panel. */

export type StoredFile = {
  path: string;
  filename: string;
  kind: AcceptedFileKind;
  size: number;
};

export type RoleRequirement = {
  text: string;
  importance: "must" | "nice";
};

export type Role = {
  title: string;
  location: string | null;
  employment_type: string | null;
  experience: string | null;
  summary: string;
  requirements: RoleRequirement[];
};

export type RequirementStatus = "open" | "closed";

export type Requirement = {
  id: string;
  company: string;
  contact_name: string | null;
  contact_email: string | null;
  description: string;
  files: StoredFile[];
  source: "client" | "team";
  status: RequirementStatus;
  /** Null until the job description has been read by the AI. */
  roles: Role[] | null;
  created_at: string;
};

export type RequirementListItem = Omit<Requirement, "description"> & {
  resumes: { score: number | null; decision: Decision }[];
};

export const decisions = ["new", "shortlisted", "rejected"] as const;
export type Decision = (typeof decisions)[number];

export type Assessment = RoleRequirement & {
  status: "met" | "partial" | "missing";
  evidence: string;
};

export type ResumeAnalysis = {
  candidate: {
    name: string | null;
    email: string | null;
    phone: string | null;
    location: string | null;
    current_title: string | null;
    years_experience: number | null;
  };
  /** Which role in the job description this resume was scored against. */
  role_title: string;
  assessments: Assessment[];
  summary: string;
  strengths: string[];
  concerns: string[];
  interview_questions: string[];
};

export type Resume = {
  id: string;
  requirement_id: string;
  file: StoredFile;
  status: "pending" | "done" | "failed";
  score: number | null;
  analysis: ResumeAnalysis | null;
  error: string | null;
  decision: Decision;
  created_at: string;
};

export function requirementTitle(requirement: Pick<Requirement, "roles" | "files">) {
  if (requirement.roles?.length) {
    return requirement.roles.map((role) => role.title).join(" / ");
  }
  return requirement.files[0]?.filename ?? "Pasted job description";
}

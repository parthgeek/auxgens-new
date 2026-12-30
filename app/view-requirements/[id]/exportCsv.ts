import type { Assessment, Resume } from "@/app/lib/requirementTypes";

function cell(value: string | number | null | undefined) {
  let text = String(value ?? "");
  // Resume text is untrusted: stop spreadsheets from running it as a formula.
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}


export function downloadCsv(name: string, resumes: Resume[]) {
  const list = (resume: Resume, status: Assessment["status"]) =>
    resume.analysis?.assessments
      .filter((item) => item.status === status)
      .map((item) => item.text)
      .join("; ");

  const lines = [
    [
      "Candidate", "Match %", "Decision", "Role", "Email", "Phone", "Location",
      "Current title", "Years of experience", "Met", "Partial", "Missing",
      "Summary", "File",
    ],
    ...resumes.map((resume) => {
      const candidate = resume.analysis?.candidate;
      return [
        candidate?.name, resume.score, resume.decision, resume.analysis?.role_title,
        candidate?.email, candidate?.phone, candidate?.location,
        candidate?.current_title, candidate?.years_experience,
        list(resume, "met"), list(resume, "partial"), list(resume, "missing"),
        resume.analysis?.summary, resume.file.filename,
      ];
    }),
  ].map((row) => row.map(cell).join(","));

  // The byte-order mark makes Excel read the file as UTF-8.
  const url = URL.createObjectURL(
    new Blob(["\uFEFF", lines.join("\r\n")], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = `${name.replace(/[^\p{L}\p{N}]+/gu, "-").slice(0, 80)}-candidates.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

import { readFiles } from "@/app/lib/documents";
import { json, portalRoute } from "@/app/lib/portalApi";
import { createRequirement } from "@/app/lib/panelStore";
import { requirementFieldLimits as limits } from "@/app/submit-requirement/requirementConfig";

export const runtime = "nodejs";

/** Adds a job description on a client's behalf, e.g. one received by email. */
export async function POST(request: Request) {
  return portalRoute(async () => {
    const form = await request.formData().catch(() => null);
    if (!form) return json({ error: "The upload could not be read." }, 400);

    const read = (key: string) => String(form.get(key) ?? "").normalize("NFKC").trim();
    const company = read("company");
    const description = read("description");
    const fileEntries = form.getAll("files");

    if (company.length < limits.company.min || company.length > limits.company.max) {
      return json({ error: "Please enter the client's company name." }, 400);
    }
    if (Boolean(description) === fileEntries.length > 0) {
      return json({ error: "Upload a document or paste the job description." }, 400);
    }
    if (
      description &&
      (description.length < limits.description.min ||
        description.length > limits.description.max)
    ) {
      return json(
        {
          error: `The description must be ${limits.description.min}–${limits.description.max.toLocaleString("en")} characters.`,
        },
        400,
      );
    }

    const files = description ? [] : await readFiles(fileEntries);
    if (typeof files === "string") return json({ error: files }, 400);

    const requirement = await createRequirement({
      company,
      contactName: null,
      contactEmail: null,
      description,
      files,
      source: "team",
    });
    return json({ id: requirement.id }, 201);
  });
}

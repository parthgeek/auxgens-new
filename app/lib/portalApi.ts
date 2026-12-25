import { NextResponse } from "next/server";
import { acceptedFileTypes } from "@/app/submit-requirement/requirementConfig";
import { isSignedIn } from "./portalSession";
import { downloadFile, storeIsConfigured } from "./panelStore";
import type { StoredFile } from "./requirementTypes";

export function json(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export const notFound = () => json({ error: "This item no longer exists." }, 404);

/** Runs a handler only for signed-in users and turns failures into clean errors. */
export async function portalRoute(handler: () => Promise<Response>) {
  if (!(await isSignedIn())) {
    return json({ error: "Your session has ended. Please sign in again." }, 401);
  }
  if (!storeIsConfigured()) {
    return json({ error: "Storage is not connected yet." }, 503);
  }
  try {
    return await handler();
  } catch (error) {
    console.error("Requirements panel request failed:", error);
    return json({ error: "Something went wrong. Please try again." }, 502);
  }
}

export async function readJson(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  return body && typeof body === "object" ? (body as Record<string, unknown>) : {};
}

export async function fileResponse(file: StoredFile) {
  const content = await downloadFile(file);
  // Browsers can only preview PDFs; Word files are downloaded.
  const disposition = file.kind === "pdf" ? "inline" : "attachment";
  return new Response(new Uint8Array(content), {
    headers: {
      "Content-Type": acceptedFileTypes[file.kind].mime,
      "Content-Disposition": `${disposition}; filename*=UTF-8''${encodeURIComponent(file.filename).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

import {
  acceptedFileTypes,
  fileKindFromName,
  formatBytes,
  uploadLimits,
  type AcceptedFileKind,
} from "@/app/submit-requirement/requirementConfig";

export type ValidatedFile = {
  filename: string;
  content: Buffer;
  contentType: string;
  kind: AcceptedFileKind;
  size: number;
};

const oleSignature = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
const zipSignature = Buffer.from([0x50, 0x4b, 0x03, 0x04]);

export function singleLine(value: string) {
  return value.replace(/[\r\n]+/g, " ").trim();
}

/** Checks the file's real contents, not just the name the browser sent. */
function contentMatchesKind(content: Buffer, kind: AcceptedFileKind) {
  switch (kind) {
    case "pdf":
      return content.subarray(0, 1024).includes("%PDF-");
    case "doc":
      return content.subarray(0, 8).equals(oleSignature);
    case "docx":
      return (
        content.subarray(0, 4).equals(zipSignature) &&
        content.includes("word/")
      );
  }
}

function safeFilename(name: string, kind: AcceptedFileKind) {
  const base = name
    .normalize("NFKC")
    .replace(/[\\/]/g, "_")
    .replace(/[\u0000-\u001F\u007F"<>|:*?]/g, "")
    .trim()
    .slice(0, 120);
  const extension = acceptedFileTypes[kind].extensions[0];
  return base.toLowerCase().endsWith(extension)
    ? base
    : `${base || "document"}${extension}`;
}

/** Returns the validated files, or a message explaining what is wrong. */
export async function readFiles(
  entries: FormDataEntryValue[],
): Promise<ValidatedFile[] | string> {
  const files = entries.filter((entry): entry is File => typeof entry !== "string");

  if (files.length !== entries.length || files.length === 0) {
    return "Please attach at least one document.";
  }
  if (files.length > uploadLimits.maxFiles) {
    return `Please attach no more than ${uploadLimits.maxFiles} files.`;
  }

  const totalBytes = files.reduce((sum, file) => sum + file.size, 0);
  if (totalBytes > uploadLimits.maxTotalBytes) {
    return `Attachments must total ${formatBytes(uploadLimits.maxTotalBytes)} or less.`;
  }

  const validated: ValidatedFile[] = [];
  for (const file of files) {
    const kind = fileKindFromName(file.name);
    if (!kind || file.size === 0) {
      return "Only PDF, DOC, or DOCX files can be uploaded.";
    }

    const content = Buffer.from(await file.arrayBuffer());
    if (!contentMatchesKind(content, kind)) {
      return `“${singleLine(file.name).slice(0, 60)}” does not look like a valid ${acceptedFileTypes[kind].label} file.`;
    }

    validated.push({
      filename: safeFilename(file.name, kind),
      content,
      contentType: acceptedFileTypes[kind].mime,
      kind,
      size: content.length,
    });
  }

  return validated;
}

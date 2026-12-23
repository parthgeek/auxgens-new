export const requirementFieldLimits = {
  name: { min: 2, max: 80 },
  email: { max: 254 },
  company: { min: 2, max: 120 },
  description: { min: 50, max: 20_000 },
} as const;

/**
 * Many serverless hosts (Vercel included) reject request bodies over ~4.5 MB,
 * so the combined upload is kept just under that. Raise both values together
 * if the site runs on a host with a larger body limit.
 */
export const uploadLimits = {
  maxFiles: 3,
  maxTotalBytes: 4 * 1024 * 1024,
} as const;

export const acceptedFileTypes = {
  pdf: {
    label: "PDF",
    extensions: [".pdf"],
    mime: "application/pdf",
  },
  doc: {
    label: "DOC",
    extensions: [".doc"],
    mime: "application/msword",
  },
  docx: {
    label: "DOCX",
    extensions: [".docx"],
    mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  },
} as const;

export type AcceptedFileKind = keyof typeof acceptedFileTypes;

export const acceptAttribute = Object.values(acceptedFileTypes)
  .flatMap((type) => [...type.extensions, type.mime])
  .join(",");

export function fileKindFromName(fileName: string): AcceptedFileKind | null {
  const lower = fileName.toLowerCase();
  for (const [kind, type] of Object.entries(acceptedFileTypes)) {
    if (type.extensions.some((extension) => lower.endsWith(extension))) {
      return kind as AcceptedFileKind;
    }
  }
  return null;
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(/\.0$/, "")} MB`;
}

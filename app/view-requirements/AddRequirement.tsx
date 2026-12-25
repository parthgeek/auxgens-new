"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import {
  acceptAttribute,
  formatBytes,
  requirementFieldLimits as limits,
  uploadLimits,
} from "../submit-requirement/requirementConfig";
import { callApi, errorMessage } from "./api";

export default function AddRequirement() {
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);
  const [fileNames, setFileNames] = useState<string[]>([]);
  const [description, setDescription] = useState("");
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const hasFiles = fileNames.length > 0;
  const hasText = Boolean(description.trim());

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!hasFiles && !hasText) {
      setError("Upload a file or paste the job description.");
      return;
    }
    // Whichever source is not in use is disabled, so it is left out here.
    const form = new FormData(event.currentTarget);
    const size = form
      .getAll("files")
      .reduce((sum, file) => sum + (file instanceof File ? file.size : 0), 0);
    if (size > uploadLimits.maxTotalBytes) {
      setError(`Files must total ${formatBytes(uploadLimits.maxTotalBytes)} or less.`);
      return;
    }
    setError("");
    setIsSaving(true);
    try {
      const { id } = await callApi<{ id: string }>("", { method: "POST", body: form });
      router.push(`/view-requirements/${id}`);
    } catch (caught) {
      setError(errorMessage(caught));
      setIsSaving(false);
    }
  }

  return (
    <form className="vr-card vr-add" onSubmit={save}>
      <label className="vr-field vr-add-company">
        Client company
        <input
          name="company"
          required
          minLength={limits.company.min}
          maxLength={limits.company.max}
        />
      </label>
      <div className="vr-sources">
        <label className="vr-field">
          Paste job description
          <textarea
            name="description"
            rows={9}
            placeholder="Role, responsibilities, must-have skills, experience and location"
            minLength={limits.description.min}
            maxLength={limits.description.max}
            disabled={hasFiles}
            value={description}
            onChange={(event) => {
              setDescription(event.target.value);
              setError("");
            }}
          />
        </label>
        <span className="vr-or">or</span>
        <div className="vr-field">
          <label htmlFor="jd-files">Upload job description</label>
          <div className={`vr-upload${hasText ? " is-disabled" : ""}`}>
            {/* Covers the whole area, so clicking and dropping both work. */}
            <input
              ref={fileInput}
              id="jd-files"
              name="files"
              type="file"
              accept={acceptAttribute}
              multiple
              disabled={hasText}
              onChange={(event) => {
                setFileNames([...(event.target.files ?? [])].map((file) => file.name));
                setError("");
              }}
            />
            {hasFiles ? (
              <>
                {fileNames.map((name, index) => (
                  <strong key={index}>{name}</strong>
                ))}
                <button
                  type="button"
                  className="vr-link"
                  onClick={() => {
                    if (fileInput.current) fileInput.current.value = "";
                    setFileNames([]);
                  }}
                >
                  Remove
                </button>
              </>
            ) : (
              <>
                <strong>Drop a file here or choose one</strong>
                <span>PDF, DOC or DOCX, {formatBytes(uploadLimits.maxTotalBytes)} max</span>
              </>
            )}
          </div>
        </div>
      </div>
      {error && <p className="vr-error" role="alert">{error}</p>}
      <button className="vr-button" disabled={isSaving}>
        {isSaving ? "Saving…" : "Save job description"}
      </button>
    </form>
  );
}

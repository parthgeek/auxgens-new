"use client";

import Script from "next/script";
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from "react";
import {
  PiArrowCounterClockwiseBold,
  PiArrowRightBold,
  PiCheckCircleDuotone,
  PiClipboardTextDuotone,
  PiCloudArrowUpDuotone,
  PiFileArrowUpDuotone,
  PiFileDocDuotone,
  PiFilePdfDuotone,
  PiLockKeyDuotone,
  PiWarningCircleDuotone,
  PiXBold,
} from "react-icons/pi";
import {
  acceptAttribute,
  acceptedFileTypes,
  fileKindFromName,
  formatBytes,
  requirementFieldLimits,
  uploadLimits,
  type AcceptedFileKind,
} from "./requirementConfig";

type FormValues = {
  name: string;
  email: string;
  company: string;
};

type FormErrors = Partial<
  Record<keyof FormValues | "files" | "description", string>
>;

type SourceMode = "upload" | "paste";

type PickedFile = {
  id: string;
  file: File;
  kind: AcceptedFileKind;
};

type Status = "idle" | "uploading" | "success" | "error";

type TurnstileApi = {
  render: (
    container: HTMLElement,
    options: {
      sitekey: string;
      action: string;
      callback: (token: string) => void;
      "expired-callback": () => void;
      "error-callback": () => void;
      theme: "light";
    },
  ) => string;
  reset: (widgetId: string) => void;
};

const initialValues: FormValues = {
  name: "",
  email: "",
  company: "",
};

const turnstileSiteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const limits = requirementFieldLimits;
const formatList = Object.values(acceptedFileTypes)
  .map((type) => type.label)
  .join(", ");

function getTurnstile() {
  return (window as Window & { turnstile?: TurnstileApi }).turnstile;
}

function validate(
  values: FormValues,
  mode: SourceMode,
  files: PickedFile[],
  description: string,
) {
  const errors: FormErrors = {};
  const name = values.name.trim();
  const email = values.email.trim();
  const company = values.company.trim();

  if (mode === "upload" && files.length === 0) {
    errors.files = "Please attach your job requirement document.";
  }

  if (mode === "paste") {
    const length = description.trim().length;
    if (length === 0) {
      errors.description = "Please paste your job description.";
    } else if (length < limits.description.min) {
      errors.description = `Please add a little more detail (at least ${limits.description.min} characters).`;
    }
  }

  if (!name) {
    errors.name = "Please enter your name.";
  } else if (name.length < limits.name.min || name.length > limits.name.max) {
    errors.name = `Use ${limits.name.min}–${limits.name.max} characters.`;
  }

  if (!email) {
    errors.email = "Please enter your work email.";
  } else if (email.length > limits.email.max || !emailPattern.test(email)) {
    errors.email = "Please enter a valid email address.";
  }

  if (!company) {
    errors.company = "Please enter your company name.";
  } else if (company.length < limits.company.min) {
    errors.company = `Use at least ${limits.company.min} characters.`;
  }

  return errors;
}

function FileGlyph({ kind }: { kind: AcceptedFileKind }) {
  const Icon = kind === "pdf" ? PiFilePdfDuotone : PiFileDocDuotone;
  return <Icon aria-hidden="true" focusable="false" />;
}

export default function RequirementForm() {
  const [values, setValues] = useState(initialValues);
  const [mode, setMode] = useState<SourceMode>("upload");
  const [files, setFiles] = useState<PickedFile[]>([]);
  const [description, setDescription] = useState("");
  const [errors, setErrors] = useState<FormErrors>({});
  const [status, setStatus] = useState<Status>("idle");
  const [submitError, setSubmitError] = useState("");
  const [progress, setProgress] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [sentFiles, setSentFiles] = useState<string[]>([]);
  const [website, setWebsite] = useState("");
  const [startedAt, setStartedAt] = useState(0);
  const [turnstileReady, setTurnstileReady] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragDepthRef = useRef(0);
  const turnstileContainerRef = useRef<HTMLDivElement>(null);
  const turnstileWidgetIdRef = useRef<string | null>(null);

  const totalBytes = files.reduce((sum, item) => sum + item.file.size, 0);
  const usage = Math.min(1, totalBytes / uploadLimits.maxTotalBytes);
  const isUploading = status === "uploading";

  useEffect(() => {
    setStartedAt(Date.now());
  }, []);

  useEffect(() => {
    const turnstile = getTurnstile();
    if (
      !turnstileSiteKey ||
      !turnstileReady ||
      !turnstile ||
      !turnstileContainerRef.current ||
      turnstileWidgetIdRef.current
    ) {
      return;
    }

    turnstileWidgetIdRef.current = turnstile.render(turnstileContainerRef.current, {
      sitekey: turnstileSiteKey,
      action: "job_requirement",
      callback: setTurnstileToken,
      "expired-callback": () => setTurnstileToken(""),
      "error-callback": () => setTurnstileToken(""),
      theme: "light",
    });
  }, [turnstileReady]);

  const resetTurnstile = () => {
    setTurnstileToken("");
    const turnstile = getTurnstile();
    if (turnstileWidgetIdRef.current && turnstile) {
      turnstile.reset(turnstileWidgetIdRef.current);
    }
  };

  const clearStatus = () => {
    if (status === "error") {
      setStatus("idle");
      setSubmitError("");
    }
  };

  const addFiles = (incoming: FileList | File[]) => {
    const list = Array.from(incoming);
    if (list.length === 0) {
      return;
    }

    let problem = "";
    const next = [...files];
    let runningTotal = totalBytes;

    for (const file of list) {
      const kind = fileKindFromName(file.name);
      if (!kind) {
        problem = `“${file.name}” isn’t supported. Please use ${formatList}.`;
        continue;
      }
      if (file.size === 0) {
        problem = `“${file.name}” is empty.`;
        continue;
      }
      if (
        next.some(
          (item) =>
            item.file.name === file.name &&
            item.file.size === file.size &&
            item.file.lastModified === file.lastModified,
        )
      ) {
        continue;
      }
      if (next.length >= uploadLimits.maxFiles) {
        problem = `You can attach up to ${uploadLimits.maxFiles} files.`;
        break;
      }
      if (runningTotal + file.size > uploadLimits.maxTotalBytes) {
        problem = `“${file.name}” would take you over the ${formatBytes(uploadLimits.maxTotalBytes)} limit.`;
        continue;
      }

      runningTotal += file.size;
      next.push({
        id: `${file.name}-${file.size}-${file.lastModified}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        kind,
      });
    }

    setFiles(next);
    setErrors((current) => ({ ...current, files: problem || undefined }));
    clearStatus();
  };

  const removeFile = (id: string) => {
    setFiles((current) => current.filter((item) => item.id !== id));
    setErrors((current) => ({ ...current, files: undefined }));
    clearStatus();
  };

  const handleInputFiles = (event: ChangeEvent<HTMLInputElement>) => {
    if (event.target.files) {
      addFiles(event.target.files);
    }
    // Allow choosing the same file again after removing it.
    event.target.value = "";
  };

  const hasFiles = (event: DragEvent) =>
    Array.from(event.dataTransfer.types).includes("Files");

  const handleDragEnter = (event: DragEvent<HTMLDivElement>) => {
    if (!hasFiles(event) || isUploading) {
      return;
    }
    event.preventDefault();
    dragDepthRef.current += 1;
    setIsDragging(true);
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!hasFiles(event) || isUploading) {
      return;
    }
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
  };

  const handleDragLeave = () => {
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDragging(false);
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    dragDepthRef.current = 0;
    setIsDragging(false);
    if (!isUploading) {
      addFiles(event.dataTransfer.files);
    }
  };

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const { name, value } = event.target;
    setValues((current) => ({ ...current, [name]: value }));
    if (errors[name as keyof FormValues]) {
      setErrors((current) => ({ ...current, [name]: undefined }));
    }
    clearStatus();
  };

  const send = (body: FormData) =>
    new Promise<{ ok: boolean; data: { success?: boolean; error?: string } }>(
      (resolve, reject) => {
        const request = new XMLHttpRequest();
        request.open("POST", "/api/job-requirement");
        request.responseType = "json";
        request.upload.onprogress = (event) => {
          if (event.lengthComputable) {
            setProgress(Math.round((event.loaded / event.total) * 100));
          }
        };
        request.onload = () => {
          const data =
            request.response && typeof request.response === "object"
              ? request.response
              : {};
          resolve({ ok: request.status >= 200 && request.status < 300, data });
        };
        request.onerror = () =>
          reject(new Error("The upload was interrupted. Please check your connection."));
        request.ontimeout = () =>
          reject(new Error("The upload took too long. Please try again."));
        request.timeout = 90_000;
        request.send(body);
      },
    );

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const nextErrors = validate(values, mode, files, description);
    setErrors(nextErrors);

    if (Object.values(nextErrors).some(Boolean)) {
      setStatus("error");
      setSubmitError("Please review the highlighted fields before submitting.");
      return;
    }

    if (turnstileSiteKey && !turnstileToken) {
      setStatus("error");
      setSubmitError("Please complete the security check before submitting.");
      return;
    }

    const body = new FormData();
    for (const [key, value] of Object.entries(values)) {
      body.append(key, value.trim());
    }
    body.append("website", website);
    body.append("startedAt", String(startedAt));
    body.append("turnstileToken", turnstileToken);
    if (mode === "upload") {
      for (const item of files) {
        body.append("files", item.file, item.file.name);
      }
    } else {
      body.append("description", description.trim());
    }

    setStatus("uploading");
    setSubmitError("");
    setProgress(0);

    try {
      const { ok, data } = await send(body);
      if (!ok || !data.success) {
        throw new Error(data.error || "We could not send your requirement.");
      }

      setSentFiles(mode === "upload" ? files.map((item) => item.file.name) : []);
      setValues(initialValues);
      setFiles([]);
      setDescription("");
      setWebsite("");
      setStartedAt(Date.now());
      setStatus("success");
    } catch (error) {
      setStatus("error");
      setSubmitError(
        error instanceof Error
          ? error.message
          : "We could not send your requirement. Please try again.",
      );
    } finally {
      if (turnstileSiteKey) {
        resetTurnstile();
      }
    }
  };

  const statusMessage = {
    idle: "Fields marked with an asterisk are required.",
    uploading:
      progress < 100 ? `Sending securely… ${progress}%` : "Delivering to our team…",
    success: "",
    error: submitError,
  }[status];

  const fieldError = (key: keyof FormValues) =>
    errors[key] ? (
      <span id={`jr-${key}-error`} className="jr-error">
        {errors[key]}
      </span>
    ) : null;

  return (
    <form className="jr-form" id="requirement-form" onSubmit={handleSubmit} noValidate>
      {turnstileSiteKey && (
        <Script
          src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
          strategy="afterInteractive"
          onLoad={() => setTurnstileReady(true)}
        />
      )}
      <div className="jr-trap" aria-hidden="true">
        <label htmlFor="jr-website">Leave this field empty</label>
        <input
          id="jr-website"
          name="website"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          value={website}
          onChange={(event) => setWebsite(event.target.value)}
        />
      </div>

      {status === "success" && (
        <div className="jr-success" role="status">
          <span className="jr-success-icon">
            <PiCheckCircleDuotone aria-hidden="true" focusable="false" />
          </span>
          <p className="eyebrow">Requirement received</p>
          <h2>Thank you. Our talent team has it.</h2>
          <p>
            A specialist will review your requirement and reach out within one
            business day to confirm scope, timelines and next steps.
          </p>
          {sentFiles.length > 0 && (
            <ul className="jr-sent">
              {sentFiles.map((name) => {
                const kind = fileKindFromName(name) ?? "pdf";
                return (
                  <li key={name} className={`jr-kind-${kind}`}>
                    <FileGlyph kind={kind} />
                    <span>{name}</span>
                    <PiCheckCircleDuotone className="jr-sent-tick" aria-hidden="true" focusable="false" />
                  </li>
                );
              })}
            </ul>
          )}
          <button
            type="button"
            className="jr-ghost"
            onClick={() => {
              setStatus("idle");
              setSentFiles([]);
            }}
          >
            <PiArrowCounterClockwiseBold aria-hidden="true" focusable="false" />
            Send another requirement
          </button>
        </div>
      )}

      <div className="jr-form-body" hidden={status === "success"}>
        <div className="jr-form-head">
          <p className="eyebrow">Share requirement</p>
          <h2>Send us your job description.</h2>
          <p>Upload a document or paste the text &mdash; our team will handle the rest.</p>
        </div>

        <fieldset
          className={`jr-group${(mode === "upload" ? errors.files : errors.description) ? " has-error" : ""}`}
        >
          <legend>
            <span>01</span> Job description <i>*</i>
          </legend>

          <div className="jr-switch" role="radiogroup" aria-label="How would you like to share it?">
            {(
              [
                { value: "upload", label: "Upload document", icon: PiFileArrowUpDuotone },
                { value: "paste", label: "Paste description", icon: PiClipboardTextDuotone },
              ] as const
            ).map(({ value, label, icon: Icon }) => (
              <label key={value} className="jr-switch-option">
                <input
                  type="radio"
                  name="source"
                  value={value}
                  checked={mode === value}
                  disabled={isUploading}
                  onChange={() => {
                    setMode(value);
                    clearStatus();
                  }}
                />
                <span>
                  <Icon aria-hidden="true" focusable="false" />
                  {label}
                </span>
              </label>
            ))}
            <span
              className="jr-switch-thumb"
              aria-hidden="true"
              style={{ transform: mode === "paste" ? "translateX(100%)" : "none" }}
            />
          </div>

          {mode === "upload" ? (
          <>
          <div
            className={`jr-drop${isDragging ? " is-dragging" : ""}${files.length ? " has-files" : ""}${isUploading ? " is-busy" : ""}`}
            onDragEnter={handleDragEnter}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
          >
            <input
              ref={fileInputRef}
              id="jr-files"
              className="jr-sr"
              type="file"
              accept={acceptAttribute}
              multiple
              disabled={isUploading}
              onChange={handleInputFiles}
              aria-describedby="jr-files-hint jr-files-error"
            />
            <label htmlFor="jr-files" className="jr-drop-target">
              <span className="jr-stack" aria-hidden="true">
                <span className="jr-sheet jr-sheet-doc">
                  <i />
                  <i />
                  <i />
                  <b>DOC</b>
                </span>
                <span className="jr-sheet jr-sheet-pdf">
                  <i />
                  <i />
                  <i />
                  <b>PDF</b>
                </span>
                <span className="jr-orb">
                  <PiCloudArrowUpDuotone />
                </span>
              </span>
              <span className="jr-drop-copy">
                <strong>
                  {isDragging ? "Release to attach" : "Drag & drop your files here"}
                </strong>
                <span>
                  or <u>browse from your computer</u>
                </span>
              </span>
              <span id="jr-files-hint" className="jr-formats">
                {Object.values(acceptedFileTypes).map((type) => (
                  <em key={type.label}>{type.label}</em>
                ))}
                <small>
                  Up to {uploadLimits.maxFiles} files · {formatBytes(uploadLimits.maxTotalBytes)} total
                </small>
              </span>
            </label>
          </div>

          {files.length > 0 && (
            <div className="jr-files">
              <ul aria-label="Attached files">
                {files.map((item) => (
                  <li key={item.id} className={`jr-file jr-kind-${item.kind}`}>
                    <span className="jr-file-icon">
                      <FileGlyph kind={item.kind} />
                    </span>
                    <span className="jr-file-meta">
                      <strong title={item.file.name}>{item.file.name}</strong>
                      <small>
                        {acceptedFileTypes[item.kind].label} · {formatBytes(item.file.size)}
                      </small>
                    </span>
                    {isUploading ? (
                      <span className="jr-file-progress" style={{ width: `${progress}%` }} aria-hidden="true" />
                    ) : (
                      <button
                        type="button"
                        className="jr-file-remove"
                        onClick={() => removeFile(item.id)}
                        aria-label={`Remove ${item.file.name}`}
                      >
                        <PiXBold aria-hidden="true" focusable="false" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
              <div className="jr-meter" aria-label="Upload allowance used">
                <span style={{ transform: `scaleX(${usage})` }} />
              </div>
              <p className="jr-meter-label">
                {formatBytes(totalBytes)} of {formatBytes(uploadLimits.maxTotalBytes)} used
                {files.length < uploadLimits.maxFiles && !isUploading && (
                  <>
                    {" · "}
                    <button type="button" onClick={() => fileInputRef.current?.click()}>
                      Add another file
                    </button>
                  </>
                )}
              </p>
            </div>
          )}

          {errors.files && (
            <span id="jr-files-error" className="jr-error jr-error-block">
              <PiWarningCircleDuotone aria-hidden="true" focusable="false" />
              {errors.files}
            </span>
          )}
          </>
          ) : (
            <div className="jr-paste">
              <label htmlFor="jr-description" className="jr-sr">
                Job description
              </label>
              <textarea
                id="jr-description"
                name="description"
                rows={9}
                placeholder={"Paste the job description here — role title, responsibilities, must-have skills etc. or any other relevant details."}
                maxLength={limits.description.max}
                value={description}
                disabled={isUploading}
                onChange={(event) => {
                  setDescription(event.target.value);
                  if (errors.description) {
                    setErrors((current) => ({ ...current, description: undefined }));
                  }
                  clearStatus();
                }}
                aria-invalid={Boolean(errors.description)}
                aria-describedby="jr-description-count jr-description-error"
              />
              <div className="jr-paste-foot">
                {errors.description ? (
                  <span id="jr-description-error" className="jr-error jr-error-block">
                    <PiWarningCircleDuotone aria-hidden="true" focusable="false" />
                    {errors.description}
                  </span>
                ) : (
                  <span />
                )}
                <span id="jr-description-count" className="jr-count">
                  {description.trim().length.toLocaleString()} / {limits.description.max.toLocaleString()}
                </span>
              </div>
            </div>
          )}
        </fieldset>

        <fieldset className="jr-group">
          <legend>
            <span>02</span> About you
          </legend>
          <div className="jr-grid">
            <div className="jr-field">
              <label htmlFor="jr-name">
                Full name <i>*</i>
              </label>
              <input
                id="jr-name"
                name="name"
                type="text"
                autoComplete="name"
                placeholder="Jane Doe"
                maxLength={limits.name.max}
                value={values.name}
                onChange={handleChange}
                aria-invalid={Boolean(errors.name)}
                aria-describedby="jr-name-error"
              />
              {fieldError("name")}
            </div>
            <div className="jr-field">
              <label htmlFor="jr-email">
                Work email <i>*</i>
              </label>
              <input
                id="jr-email"
                name="email"
                type="email"
                autoComplete="email"
                placeholder="jane@company.com"
                maxLength={limits.email.max}
                value={values.email}
                onChange={handleChange}
                aria-invalid={Boolean(errors.email)}
                aria-describedby="jr-email-error"
              />
              {fieldError("email")}
            </div>
            <div className="jr-field jr-field-wide">
              <label htmlFor="jr-company">
                Company <i>*</i>
              </label>
              <input
                id="jr-company"
                name="company"
                type="text"
                autoComplete="organization"
                placeholder="Enter the name of your company"
                maxLength={limits.company.max}
                value={values.company}
                onChange={handleChange}
                aria-invalid={Boolean(errors.company)}
                aria-describedby="jr-company-error"
              />
              {fieldError("company")}
            </div>
          </div>
        </fieldset>

        {turnstileSiteKey && (
          <div className="jr-security-check">
            <div ref={turnstileContainerRef} />
          </div>
        )}

        <div className="jr-actions">
          <div className="jr-status-wrap">
            <p className={`jr-status jr-status-${status}`} aria-live="polite">
              {statusMessage}
            </p>
            {isUploading && (
              <div className="jr-progress" aria-hidden="true">
                <span style={{ transform: `scaleX(${progress / 100})` }} />
              </div>
            )}
            {!isUploading && (
              <p className="jr-privacy">
                <PiLockKeyDuotone aria-hidden="true" focusable="false" />
                Sent over an encrypted connection and shared only with our talent team.
              </p>
            )}
          </div>
          <button className="jr-submit" type="submit" disabled={isUploading}>
            <span>{isUploading ? "Uploading…" : "Submit requirement"}</span>
            <PiArrowRightBold className="jr-submit-arrow" aria-hidden="true" focusable="false" />
          </button>
        </div>
      </div>
    </form>
  );
}

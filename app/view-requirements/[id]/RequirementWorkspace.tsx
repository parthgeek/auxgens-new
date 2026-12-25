"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type DragEvent } from "react";
import {
  requirementTitle,
  type Decision,
  type Requirement,
  type RequirementStatus,
  type Resume,
  type Role,
} from "@/app/lib/requirementTypes";
import {
  acceptAttribute,
  fileKindFromName,
  formatBytes,
  uploadLimits,
} from "@/app/submit-requirement/requirementConfig";
import { callApi, errorMessage, sendJson } from "../api";
import ConfirmButton from "../ConfirmButton";
import DateText from "../DateText";
import SignOutButton from "../SignOutButton";
import { downloadCsv } from "./exportCsv";
import ResumeCard from "./ResumeCard";

type Upload = { key: string; name: string; error?: string };
type Filter = Decision | "all";

const parallelJobs = 3;
const filterLabels: Record<Filter, string> = {
  all: "All",
  new: "To review",
  shortlisted: "Shortlisted",
  rejected: "Rejected",
};

async function runInParallel<T>(items: T[], job: (item: T) => Promise<void>) {
  const queue = [...items];
  await Promise.all(
    Array.from({ length: parallelJobs }, async () => {
      for (let item = queue.shift(); item !== undefined; item = queue.shift()) {
        await job(item);
      }
    }),
  );
}

export default function RequirementWorkspace({
  requirement,
  initialResumes,
  aiReady,
}: {
  requirement: Requirement;
  initialResumes: Resume[];
  aiReady: boolean;
}) {
  const router = useRouter();
  const apiPath = `/${requirement.id}`;
  const [roles, setRoles] = useState(requirement.roles);
  const [rolesError, setRolesError] = useState("");
  const [status, setStatus] = useState(requirement.status);
  const [resumes, setResumes] = useState(initialResumes);
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [analysing, setAnalysing] = useState<ReadonlySet<string>>(new Set());
  const [filter, setFilter] = useState<Filter>("all");
  const [minimum, setMinimum] = useState(0);
  const [error, setError] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const rolesRequest = useRef<Promise<Role[] | null> | null>(null);

  // Everything that needs the job description shares one request for it.
  const loadRoles = useCallback(() => {
    rolesRequest.current ??= callApi<{ roles: Role[] }>(`/${requirement.id}/analyze`, {
      method: "POST",
    }).then(
      (result) => {
        setRoles(result.roles);
        setRolesError("");
        return result.roles;
      },
      (caught) => {
        rolesRequest.current = null;
        setRolesError(errorMessage(caught));
        return null;
      },
    );
    return rolesRequest.current;
  }, [requirement.id]);

  useEffect(() => {
    if (aiReady && !requirement.roles) void loadRoles();
  }, [aiReady, requirement.roles, loadRoles]);

  const isWorking = uploads.some((upload) => !upload.error) || analysing.size > 0;
  useEffect(() => {
    if (!isWorking) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [isWorking]);

  const replaceResume = (next: Resume) =>
    setResumes((current) => current.map((item) => (item.id === next.id ? next : item)));

  async function analyse(id: string) {
    setAnalysing((current) => new Set(current).add(id));
    try {
      if (!roles && !(await loadRoles())) return;
      const result = await callApi<{ resume: Resume }>(
        `${apiPath}/resumes/${id}/analyze`,
        { method: "POST" },
      );
      // Keep a decision made while the analysis was running.
      setResumes((current) =>
        current.map((item) =>
          item.id === id ? { ...result.resume, decision: item.decision } : item,
        ),
      );
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setAnalysing((current) => {
        const next = new Set(current);
        next.delete(id);
        return next;
      });
    }
  }

  async function addFiles(files: File[]) {
    setError("");
    const batch = files.map((file) => {
      let problem: string | undefined;
      if (!fileKindFromName(file.name)) problem = "Only PDF, DOC or DOCX files can be used.";
      else if (file.size > uploadLimits.maxTotalBytes)
        problem = `Must be ${formatBytes(uploadLimits.maxTotalBytes)} or less.`;
      return { key: crypto.randomUUID(), name: file.name, error: problem, file };
    });
    setUploads((current) => [
      ...current.filter((upload) => !upload.error),
      ...batch.map(({ key, name, error: problem }) => ({ key, name, error: problem })),
    ]);

    await runInParallel(
      batch.filter((item) => !item.error),
      async ({ key, file }) => {
        const body = new FormData();
        body.set("file", file);
        let resume: Resume;
        try {
          ({ resume } = await callApi<{ resume: Resume }>(`${apiPath}/resumes`, {
            method: "POST",
            body,
          }));
        } catch (caught) {
          setUploads((current) =>
            current.map((upload) =>
              upload.key === key ? { ...upload, error: errorMessage(caught) } : upload,
            ),
          );
          return;
        }
        setResumes((current) => [...current, resume]);
        setUploads((current) => current.filter((upload) => upload.key !== key));
        if (aiReady) await analyse(resume.id);
      },
    );
  }

  function drop(event: DragEvent) {
    event.preventDefault();
    setIsDragging(false);
    void addFiles([...event.dataTransfer.files]);
  }

  async function attempt(action: () => Promise<void>) {
    setError("");
    try {
      await action();
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  const changeStatus = (next: RequirementStatus) =>
    attempt(async () => {
      await sendJson(apiPath, "PATCH", { status: next });
      setStatus(next);
    });

  const decide = (id: string, decision: Decision) =>
    attempt(async () => {
      const result = await sendJson<{ resume: Resume }>(
        `${apiPath}/resumes/${id}`,
        "PATCH",
        { decision },
      );
      replaceResume(result.resume);
    });

  const removeResume = (id: string) =>
    attempt(async () => {
      await callApi(`${apiPath}/resumes/${id}`, { method: "DELETE" });
      setResumes((current) => current.filter((item) => item.id !== id));
    });

  const removeRequirement = () =>
    attempt(async () => {
      await callApi(apiPath, { method: "DELETE" });
      router.push("/view-requirements");
      router.refresh();
    });

  const title = requirementTitle({ roles, files: requirement.files });
  const visible = resumes
    .filter(
      (resume) =>
        (filter === "all" || resume.decision === filter) &&
        (minimum === 0 || (resume.score ?? -1) >= minimum),
    )
    .sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
  const waiting = resumes.filter(
    (resume) => resume.status !== "done" && !analysing.has(resume.id),
  );

  return (
    <>
      <header className="vr-head">
        <div>
          <Link href="/view-requirements" className="vr-link">
            ← All requirements
          </Link>
          <h1>{title}</h1>
          <p className="vr-muted">
            {requirement.company} · Received <DateText value={requirement.created_at} />
          </p>
        </div>
        <div className="vr-actions">
          <button
            type="button"
            className="vr-button vr-secondary"
            onClick={() => changeStatus(status === "open" ? "closed" : "open")}
          >
            {status === "open" ? "Close requirement" : "Reopen requirement"}
          </button>
          <SignOutButton />
        </div>
      </header>

      {!aiReady && (
        <p className="vr-notice">
          Resumes can be stored, but not scored until <code>OPENAI_API_KEY</code> is set
          on the server.
        </p>
      )}
      {error && <p className="vr-notice is-error" role="alert">{error}</p>}

      <div className="vr-columns">
        <aside className="vr-card vr-jd">
          <h2>Job description</h2>
          {(requirement.contact_name || requirement.contact_email) && (
            <p>
              {requirement.contact_name}
              {requirement.contact_email && (
                <>
                  <br />
                  <a className="vr-link" href={`mailto:${requirement.contact_email}`}>
                    {requirement.contact_email}
                  </a>
                </>
              )}
            </p>
          )}
          {requirement.files.map((file, index) => (
            <a
              key={file.path}
              className="vr-link"
              href={`/api/view-requirements${apiPath}/files/${index}`}
              target="_blank"
              rel="noreferrer"
            >
              {file.filename} ({formatBytes(file.size)})
            </a>
          ))}
          {requirement.description && (
            <details>
              <summary>Original text</summary>
              <p className="vr-original">{requirement.description}</p>
            </details>
          )}

          {roles?.map((role, index) => (
            <section key={index} className="vr-role">
              {roles.length > 1 && <h3>{role.title}</h3>}
              <p>{role.summary}</p>
              <p className="vr-muted">
                {[role.experience, role.location, role.employment_type]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              {(["must", "nice"] as const).map((importance) => {
                const items = role.requirements.filter(
                  (item) => item.importance === importance,
                );
                return (
                  items.length > 0 && (
                    <div key={importance}>
                      <h4>{importance === "must" ? "Must have" : "Nice to have"}</h4>
                      <ul>
                        {items.map((item, itemIndex) => (
                          <li key={itemIndex}>{item.text}</li>
                        ))}
                      </ul>
                    </div>
                  )
                );
              })}
            </section>
          ))}
          {!roles && aiReady && !rolesError && (
            <p className="vr-muted" role="status">Reading the job description…</p>
          )}
          {rolesError && (
            <div>
              <p className="vr-error" role="alert">{rolesError}</p>
              <button
                type="button"
                className="vr-link"
                onClick={() => {
                  setRolesError("");
                  void loadRoles();
                }}
              >
                Try again
              </button>
            </div>
          )}
          <ConfirmButton
            label="Delete requirement"
            question="Delete this and all its resumes?"
            onConfirm={removeRequirement}
          />
        </aside>

        <section aria-label="Resumes">
          <label
            className={`vr-drop${isDragging ? " is-dragging" : ""}`}
            onDragOver={(event) => {
              event.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={drop}
          >
            <input
              type="file"
              className="vr-sr"
              accept={acceptAttribute}
              multiple
              onChange={(event) => {
                void addFiles([...(event.target.files ?? [])]);
                event.target.value = "";
              }}
            />
            <strong>Drop resumes here or choose files</strong>
            <span>
              PDF, DOC or DOCX, up to {formatBytes(uploadLimits.maxTotalBytes)} each. Add as
              many as you need.
            </span>
          </label>

          {uploads.length > 0 && (
            <ul className="vr-uploads" aria-live="polite">
              {uploads.map((upload) => (
                <li key={upload.key}>
                  <span>{upload.name}</span>
                  <span className={upload.error ? "vr-error" : "vr-muted"}>
                    {upload.error ?? "Uploading…"}
                  </span>
                </li>
              ))}
            </ul>
          )}

          {resumes.length > 0 && (
            <div className="vr-toolbar">
              <div className="vr-tabs" role="group" aria-label="Filter by decision">
                {(Object.keys(filterLabels) as Filter[]).map((value) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={filter === value}
                    onClick={() => setFilter(value)}
                  >
                    {filterLabels[value]}{" "}
                    <span>
                      {value === "all"
                        ? resumes.length
                        : resumes.filter((item) => item.decision === value).length}
                    </span>
                  </button>
                ))}
              </div>
              <label className="vr-decision">
                <span className="vr-sr">Minimum match</span>
                <select
                  value={minimum}
                  onChange={(event) => setMinimum(Number(event.target.value))}
                >
                  <option value={0}>Any match</option>
                  <option value={50}>50% and above</option>
                  <option value={75}>75% and above</option>
                </select>
              </label>
              <div className="vr-actions">
                {aiReady && waiting.length > 0 && (
                  <button
                    type="button"
                    className="vr-link"
                    onClick={() => {
                      setError("");
                      void runInParallel(waiting, (resume) => analyse(resume.id));
                    }}
                  >
                    Analyse {waiting.length} unscored
                  </button>
                )}
                <button
                  type="button"
                  className="vr-link"
                  disabled={visible.length === 0}
                  onClick={() => downloadCsv(title, visible)}
                >
                  Export CSV
                </button>
              </div>
            </div>
          )}

          {visible.length > 0 ? (
            <>
              <ul className="vr-resumes">
                {visible.map((resume) => (
                  <ResumeCard
                    key={resume.id}
                    resume={resume}
                    fileUrl={`/api/view-requirements${apiPath}/resumes/${resume.id}/file`}
                    showRole={(roles?.length ?? 0) > 1}
                    isAnalysing={analysing.has(resume.id)}
                    canAnalyse={aiReady}
                    onAnalyse={() => {
                      setError("");
                      void analyse(resume.id);
                    }}
                    onDecide={(decision) => decide(resume.id, decision)}
                    onDelete={() => removeResume(resume.id)}
                  />
                ))}
              </ul>
              <p className="vr-muted vr-footnote">
                Match is the share of requirements met. Must-haves count three times as
                much as nice-to-haves, and partly met counts half. AI can miss things, so
                read the resume before rejecting anyone.
              </p>
            </>
          ) : (
            <div className="vr-empty">
              <h2>{resumes.length ? "No resumes match these filters" : "No resumes yet"}</h2>
              {resumes.length === 0 && (
                <p>Upload some and each will be scored against this job description.</p>
              )}
            </div>
          )}
        </section>
      </div>
    </>
  );
}

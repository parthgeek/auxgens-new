import { useState, type CSSProperties } from "react";
import { PiCheckBold, PiCircleHalfFill, PiXBold } from "react-icons/pi";
import type { Assessment, Decision, Resume } from "@/app/lib/requirementTypes";
import ConfirmButton from "../ConfirmButton";

const statuses = [
  { key: "met", label: "met", icon: PiCheckBold },
  { key: "partial", label: "partly met", icon: PiCircleHalfFill },
  { key: "missing", label: "not shown", icon: PiXBold },
] as const;

function matchLabel(score: number) {
  if (score >= 75) return "Strong match";
  return score >= 50 ? "Partial match" : "Weak match";
}

/** Red at 0%, amber at 50%, green at 100%. */
function matchHue(score: number) {
  return Math.round(score < 50 ? 8 + score * 0.68 : 42 + (score - 50) * 1.5);
}

/** The ring holds the candidate's photo, or the percentage when there is none. */
function ScoreRing({
  score,
  isAnalysing,
  photoUrl,
}: {
  score: number | null;
  isAnalysing: boolean;
  photoUrl: string;
}) {
  const [hasPhoto, setHasPhoto] = useState(false);
  const value = <strong>{isAnalysing ? "…" : score === null ? "–" : `${score}%`}</strong>;
  return (
    <div className={`vr-score${isAnalysing ? " is-busy" : ""}`}>
      <div className="vr-ring">
        <svg viewBox="0 0 36 36" aria-hidden="true">
          <circle cx="18" cy="18" r="15.5" />
          {(isAnalysing || Boolean(score)) && (
            <circle
              className="vr-ring-value"
              cx="18"
              cy="18"
              r="15.5"
              pathLength="100"
              strokeDasharray={`${isAnalysing ? 25 : score} 100`}
            />
          )}
        </svg>
        {/* eslint-disable-next-line @next/next/no-img-element -- private, already sized */}
        <img
          // The photo can finish loading before React attaches onLoad.
          ref={(image) => {
            if (image?.complete && image.naturalWidth > 0) setHasPhoto(true);
          }}
          className={`vr-photo${hasPhoto ? " is-loaded" : ""}`}
          src={photoUrl}
          alt=""
          loading="lazy"
          onLoad={() => setHasPhoto(true)}
        />
        {!hasPhoto && value}
      </div>
      <div>
        {hasPhoto && !isAnalysing && score !== null && value}
        <span>
          {isAnalysing ? "Analysing" : score === null ? "Not scored" : matchLabel(score)}
        </span>
      </div>
    </div>
  );
}

/** One block per requirement, grouped by result, with a legend that counts them. */
function RequirementBar({ assessments }: { assessments: Assessment[] }) {
  const groups = statuses.map((status) => ({
    ...status,
    items: assessments.filter((item) => item.status === status.key),
  }));
  return (
    <div>
      <div className="vr-blocks" aria-hidden="true">
        {groups.flatMap(({ key, label, items }) =>
          items.map((item, index) => (
            <i key={`${key}-${index}`} className={`is-${key}`} title={`${item.text}: ${label}`} />
          )),
        )}
      </div>
      <p className="vr-legend">
        {groups
          .filter(({ items }) => items.length > 0)
          .map(({ key, label, icon: Icon, items }) => (
            <span key={key}>
              <Icon className={`vr-icon is-${key}`} aria-hidden="true" />
              {items.length} {label}
            </span>
          ))}
      </p>
    </div>
  );
}

function Points({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <section>
      <h4>{title}</h4>
      <ul>
        {items.map((item, index) => (
          <li key={index}>{item}</li>
        ))}
      </ul>
    </section>
  );
}

export default function ResumeCard({
  resume,
  fileUrl,
  photoUrl,
  showRole,
  isAnalysing,
  canAnalyse,
  onAnalyse,
  onDecide,
  onDelete,
}: {
  resume: Resume;
  fileUrl: string;
  photoUrl: string;
  showRole: boolean;
  isAnalysing: boolean;
  canAnalyse: boolean;
  onAnalyse: () => void;
  onDecide: (decision: Decision) => void;
  onDelete: () => Promise<void>;
}) {
  const { analysis, score } = resume;
  const candidate = analysis?.candidate;
  const manage = (
    <>
      <button
        type="button"
        className="vr-link"
        disabled={isAnalysing || !canAnalyse}
        onClick={onAnalyse}
      >
        {analysis ? "Analyse again" : "Analyse"}
      </button>
      <ConfirmButton label="Delete" question="Delete this resume?" onConfirm={onDelete} />
    </>
  );

  return (
    <li
      className={`vr-card vr-resume${score === null ? "" : " is-scored"}`}
      style={score === null ? undefined : ({ "--hue": matchHue(score) } as CSSProperties)}
    >
      <ScoreRing score={score} isAnalysing={isAnalysing} photoUrl={photoUrl} />

      <div className="vr-resume-body">
        <div className="vr-resume-top">
          <div>
            <h3>{candidate?.name ?? resume.file.filename}</h3>
            {candidate && (
              <p className="vr-resume-meta">
                {[
                  candidate.current_title,
                  candidate.years_experience !== null && `${candidate.years_experience} yrs`,
                  candidate.location,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            )}
          </div>
          <label className="vr-decision">
            <span className="vr-sr">Decision</span>
            <select
              value={resume.decision}
              onChange={(event) => onDecide(event.target.value as Decision)}
            >
              <option value="new">To review</option>
              <option value="shortlisted">Shortlisted</option>
              <option value="rejected">Rejected</option>
            </select>
          </label>
        </div>

        {resume.status === "failed" && !isAnalysing && (
          <p className="vr-error">{resume.error}</p>
        )}

        {analysis && showRole && (
          <p className="vr-resume-meta">Scored for {analysis.role_title}</p>
        )}
        {analysis && <RequirementBar assessments={analysis.assessments} />}

        <div className="vr-resume-links">
          <a className="vr-link" href={fileUrl} target="_blank" rel="noreferrer">
            Open resume
          </a>
          {!analysis && manage}
        </div>

        {analysis && (
          <details>
            <summary>Details</summary>
            <div className="vr-analysis">
              <p>{analysis.summary}</p>
              {(candidate?.email || candidate?.phone) && (
                <p>{[candidate.email, candidate.phone].filter(Boolean).join(" · ")}</p>
              )}
              <ul className="vr-checks">
                {statuses.flatMap(({ key, label, icon: Icon }) =>
                  analysis.assessments
                    .filter((item) => item.status === key)
                    .map((item, index) => (
                      <li key={`${key}-${index}`}>
                        <Icon className={`vr-icon is-${key}`} aria-hidden="true" />
                        <span>
                          <span className="vr-sr">{label}: </span>
                          <strong>{item.text}</strong>
                          {item.importance === "nice" && " (nice to have)"}
                          <small>{item.evidence}</small>
                        </span>
                      </li>
                    )),
                )}
              </ul>
              <div className="vr-points">
                <Points title="Strengths" items={analysis.strengths} />
                <Points title="Concerns" items={analysis.concerns} />
                <Points title="Interview questions" items={analysis.interview_questions} />
              </div>
              <div className="vr-resume-links">{manage}</div>
            </div>
          </details>
        )}
      </div>
    </li>
  );
}

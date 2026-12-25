"use client";

import Link from "next/link";
import { useState } from "react";
import { requirementTitle, type RequirementListItem } from "../lib/requirementTypes";
import AddRequirement from "./AddRequirement";
import DateText from "./DateText";
import SignOutButton from "./SignOutButton";

const filters = ["open", "closed", "all"] as const;

export default function RequirementList({
  requirements,
}: {
  requirements: RequirementListItem[];
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<(typeof filters)[number]>("open");
  const [isAdding, setIsAdding] = useState(false);

  const search = query.trim().toLowerCase();
  const visible = requirements.filter(
    (item) =>
      (filter === "all" || item.status === filter) &&
      [requirementTitle(item), item.company, item.contact_name, item.contact_email]
        .join(" ")
        .toLowerCase()
        .includes(search),
  );

  return (
    <>
      <header className="vr-head">
        <h1>Client requirements</h1>
        <div className="vr-actions">
          <button
            type="button"
            className="vr-button"
            aria-expanded={isAdding}
            onClick={() => setIsAdding((open) => !open)}
          >
            {isAdding ? "Cancel" : "Add job description"}
          </button>
          <SignOutButton />
        </div>
      </header>

      {isAdding && <AddRequirement />}

      <div className="vr-toolbar">
        <input
          type="search"
          className="vr-search"
          aria-label="Search requirements"
          placeholder="Search by role, company or contact"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <div className="vr-tabs" role="group" aria-label="Filter by status">
          {filters.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={filter === value}
              onClick={() => setFilter(value)}
            >
              {value}{" "}
              <span>
                {value === "all"
                  ? requirements.length
                  : requirements.filter((item) => item.status === value).length}
              </span>
            </button>
          ))}
        </div>
      </div>

      {visible.length === 0 ? (
        <div className="vr-empty">
          <h2>{requirements.length ? "No matching requirements" : "No requirements yet"}</h2>
          <p>
            {requirements.length
              ? "Try another search or status."
              : "Job descriptions sent through the website will appear here. You can also add one yourself."}
          </p>
        </div>
      ) : (
        <ul className="vr-card vr-list">
          {visible.map((item) => {
            const scores = item.resumes.flatMap(({ score }) => score ?? []);
            const shortlisted = item.resumes.filter(
              ({ decision }) => decision === "shortlisted",
            ).length;
            return (
              <li key={item.id}>
                <Link href={`/view-requirements/${item.id}`} className="vr-row">
                  <span className="vr-row-main">
                    <strong>{requirementTitle(item)}</strong>
                    <span className="vr-muted">
                      {[item.company, item.contact_name].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <span>
                    {item.resumes.length} {item.resumes.length === 1 ? "resume" : "resumes"}
                    <small>{shortlisted} shortlisted</small>
                  </span>
                  <span>
                    {scores.length ? `${Math.max(...scores)}%` : "–"}
                    <small>best match</small>
                  </span>
                  <span>
                    <DateText value={item.created_at} />
                    <small>{item.status}</small>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

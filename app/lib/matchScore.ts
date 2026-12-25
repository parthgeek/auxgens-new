import type { Assessment } from "./requirementTypes";

const importanceWeight = { must: 3, nice: 1 } as const;
const statusCredit = { met: 1, partial: 0.5, missing: 0 } as const;

/** Share of the role's weighted requirements that the resume satisfies. */
export function matchScore(assessments: Assessment[]) {
  let earned = 0;
  let available = 0;
  for (const { importance, status } of assessments) {
    earned += importanceWeight[importance] * statusCredit[status];
    available += importanceWeight[importance];
  }
  return available ? Math.round((earned / available) * 100) : 0;
}

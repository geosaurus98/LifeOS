/**
 * DecisionLab backup → open decisions.
 *
 * Only the title and status of decisions still being *considered* are read.
 * Transactions, accounts, budgets, amounts and option details are never
 * touched, and the analysis stays in DecisionLab (LifeOS links to it).
 */
import { z } from "zod";
import { ImportError } from "./formlab";

export const DECISIONLAB_FORMAT = "decisionlab-backup";
export const DECISIONLAB_ENCRYPTED = "decisionlab-encrypted-backup";

export interface ImportedDecision {
  externalKey: string;
  title: string;
}

const shape = z.object({ format: z.literal(DECISIONLAB_FORMAT), data: z.record(z.string(), z.array(z.unknown())) });
const decision = z.object({ id: z.string().min(1), title: z.string().trim().min(1).max(300), status: z.string() });

export function extractDecisionLabDecisions(raw: unknown): { decisions: ImportedDecision[]; skipped: number } {
  if (typeof raw === "object" && raw !== null && (raw as { format?: unknown }).format === DECISIONLAB_ENCRYPTED) {
    throw new ImportError("This DecisionLab backup is encrypted. Export an unencrypted backup from DecisionLab (it contains your financial data, so delete it after importing).");
  }
  const parsed = shape.safeParse(raw);
  if (!parsed.success) throw new ImportError("This is not a DecisionLab backup (expected format “decisionlab-backup”).");
  const decisions: ImportedDecision[] = [];
  let skipped = 0;
  for (const row of parsed.data.data.decisions ?? []) {
    const d = decision.safeParse(row);
    if (!d.success) {
      skipped++;
      continue;
    }
    if (d.data.status === "considering") decisions.push({ externalKey: `decisionlab:${d.data.id}`, title: d.data.title });
  }
  return { decisions, skipped };
}

// [utils]

import { api } from "@/lib/api";

/** How long a summary read for a hover is used again before it is asked for anew. */
const KEEP_MS = 60_000;

const kept = new Map<string, { at: number; summary: Promise<string | null> }>();

/** One note's whole summary, for the card a hover shows (`lib/tooltip.ts`). Null when it has none or cannot be read; a failed read is not kept. */
export function noteSummary(id: string): Promise<string | null> {
  const had = kept.get(id);
  if (had && Date.now() - had.at < KEEP_MS) return had.summary;
  const summary = api<{ summaries: Record<string, string> }>(`/api/recordings/summaries?ids=${encodeURIComponent(id)}`)
    .then((r) => r.summaries[id] ?? null)
    .catch(() => {
      kept.delete(id);
      return null;
    });
  kept.set(id, { at: Date.now(), summary });
  return summary;
}

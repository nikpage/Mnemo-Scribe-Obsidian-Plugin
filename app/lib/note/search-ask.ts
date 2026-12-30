// [Librarian]

import type { Filters } from "@/hooks/use-search";
import type { ReadQuery } from "@/lib/note/read-query";

/** How long the words stand still before they are matched (free), and before their meaning is asked for (a model call). */
export const WORDS_MS = 250;
export const MEANING_MS = 900;
/** The fewest letters worth a meaning. */
const MEANING_MIN = 3;

/** The filters chosen, with the tags and the date read from the words: a day is whole, in this person's own time. */
export function narrowed(filters: Filters, read: ReadQuery): Filters {
  const tags = [...new Set([...(filters.tags ?? []), ...read.tags.map((x) => x.tag)])];
  const start = read.date?.from ? new Date(`${read.date.from}T00:00:00`).toISOString() : null;
  const end = read.date?.to ? new Date(`${read.date.to}T23:59:59.999`).toISOString() : null;
  const from = [filters.from, start].filter((x): x is string => !!x).sort().at(-1) ?? null;
  const to = [filters.to, end].filter((x): x is string => !!x).sort()[0] ?? null;
  return { ...filters, ...(tags.length ? { tags } : {}), from, to };
}

/**
 * Where the meaning is asked for: only once `asked` (the words and filters now)
 * is what has stood still, never on a keystroke; never for filters alone, nor
 * in Cold storage or Trash, which the AI does not read.
 */
export function meaningUrl({ asked, still, shelf }: { asked: string; still: string; shelf?: string }): string | null {
  if (!asked || asked !== still || shelf) return null;
  const [words, rest] = JSON.parse(asked) as [string, string];
  if (words.length < MEANING_MIN) return null;
  const params = new URLSearchParams(rest);
  params.set("q", words);
  params.set("fuzzy", "1");
  return `/api/notes/search?${params}`;
}

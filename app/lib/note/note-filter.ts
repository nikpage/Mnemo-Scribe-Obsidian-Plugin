// [Librarian]

import { type Kind, type KindPassage, kindMatch } from "@/lib/note/kinds";

/** What a search is narrowed by: the search screen's filters. */
export interface SearchFilters {
  /** Notes carrying every one of these. */
  tags: string[];
  /** Notes with a passage of every one of these Kinds, holding the tags too (`kindMatch()`). */
  kinds?: Kind[];
  from: string | null;
  to: string | null;
  language: string | null;
  /** Only notes with something to do. */
  withActions: boolean;
  /** Only these notes: what the map was opened on (`lib/note/ref.ts`). */
  ids?: string[] | null;
}

/** Whether a note passes the filters; its passages are asked for only where a Kind narrows. */
export function passes(
  note: { id: string; recorded_at: string; tags: string[] | null; language?: string | null; todo: boolean; journal: boolean },
  filters: SearchFilters,
  passages: KindPassage[] = []
): boolean {
  if (filters.ids && !filters.ids.includes(note.id)) return false;
  if (!filters.tags.every((tag) => note.tags?.includes(tag))) return false;
  if (filters.from && Date.parse(note.recorded_at) < Date.parse(filters.from)) return false;
  if (filters.to && Date.parse(note.recorded_at) > Date.parse(filters.to)) return false;
  if (filters.language && note.language !== filters.language) return false;
  // "Has something to do" is a property of the analysis, not a column.
  if (filters.withActions && !note.todo) return false;
  return !filters.kinds?.length || kindMatch({ tags: note.tags ?? [], journal: note.journal }, passages, filters.kinds, filters.tags);
}

/** Whether anything narrows the notes at all. */
export const narrows = (f: SearchFilters): boolean =>
  Boolean(f.ids || f.tags.length || f.kinds?.length || f.from || f.to || f.language || f.withActions);

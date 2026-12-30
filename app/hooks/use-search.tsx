"use client";

// [Librarian]
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { answered, answeredNow, useApi } from "@/lib/api";
import { useCounts } from "@/hooks/use-notes-page";
import type { Shelf } from "@/lib/note/shelf";
import type { Kind } from "@/lib/note/kinds";
import type { LibraryRow } from "@/lib/note/brain-library";
import { type ReadQuery, readQuery, without } from "@/lib/note/read-query";
import { MEANING_MS, WORDS_MS, meaningUrl, narrowed } from "@/lib/note/search-ask";

export type SearchResult = {
  note: {
    id: string;
    label: string;
    recorded_at: string;
    path: string;
    tags: string[];
    shelf?: Shelf;
    /** Narrowed by a tag: it reaches the note only through fiction. */
    in_fiction?: boolean;
  };
  excerpt: string;
};

/** Everything that narrows a search. */
export type Filters = {
  tags?: string[];
  /** Kinds one passage must all be, with the tags (`kindMatch()`). */
  kinds?: Kind[];
  from?: string | null;
  to?: string | null;
  language?: string;
  actionsOnly?: boolean;
  /** Cold storage or Trash, searched only in their own view. None: the shelves search reads. */
  shelf?: Extract<Shelf, "cold" | "trash">;
  /** What the map was opened on: a thing's address, a note, or any of these tags (`lib/note/anchors.ts`). */
  on?: string;
  note?: string;
  any?: string[];
};

type Search = {
  query: string;
  setQuery: (q: string) => void;
  /** How the words typed were understood: a tag, a date, and what is left to match. */
  read: ReadQuery;
  /** A chip's × : its text goes from the box. */
  drop: (raw: string) => void;
  /** A chip read wrongly: its text is plain words again. */
  asWords: (raw: string) => void;
  /** The page owns the filters. */
  setFilters: (f: Filters) => void;
  /** The filters with what was read from the words. */
  within: Filters;
  results: SearchResult[] | null;
  /** Whether `results` are still those of the words before. */
  due: boolean;
  /** Below this a query is not yet a search, and the groups stay on screen. */
  active: boolean;
  /** What only the meaning found, once the words have settled; its own group. */
  meaning: SearchResult[];
  /** Whether the meaning is still to come for the words on screen. */
  meaningDue: boolean;
  /** More notes match by name or tag than are shown; `showMore` adds the next page of them. */
  more: boolean;
  showMore: () => void;
  /** Brain outputs whose title or text holds the words: their own group, never a note. */
  brain: LibraryRow[];
};

const Ctx = createContext<Search | null>(null);

const MIN = 2;

export function useSearch(): Search {
  const s = useContext(Ctx);
  if (!s) throw new Error("useSearch outside SearchProvider");
  return s;
}

/** The filters, as the API expects them. */
export function searchParams(query: string, f: Filters): URLSearchParams {
  const params = new URLSearchParams({ q: query });
  if (f.tags?.length) params.set("tags", f.tags.join(","));
  if (f.kinds?.length) params.set("kinds", f.kinds.join(","));
  if (f.from) params.set("from", f.from);
  if (f.to) params.set("to", f.to);
  if (f.language) params.set("language", f.language);
  if (f.actionsOnly) params.set("actions", "1");
  if (f.shelf) params.set("shelf", f.shelf);
  if (f.on) params.set("on", f.on);
  if (f.note) params.set("note", f.note);
  if (f.any?.length) params.set("any", f.any.join(","));
  return params;
}

/** What the server's typed search answers: notes matching by name or tag, then by the words inside. */
type Typed = { results: SearchResult[]; names?: { results: SearchResult[]; more: boolean }; brain?: LibraryRow[] };

/** `value` once it has stood still for `ms`. */
function useStill(value: string, ms: number): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

const NO_SETS: { tags: string[] }[] = [];

/**
 * One search for the whole app.
 *
 * What is typed is read first, here, by code (`readQuery()`): a #tag of theirs
 * and a loose date become filters. Once typing pauses the server is asked,
 * free — no model, nothing billed — for the notes whose name or tags match, a
 * page at a time, and under them the notes whose own words do. The browser
 * holds no list of every note to match against: that list was every screen's
 * wait. What was found for the words before stays on screen until the new
 * answer lands, so the list never blinks empty. The meaning is asked once,
 * when the words have stood still for longer, and what it adds is a group of
 * its own under the rest, so nothing already on screen moves.
 */
export function SearchProvider({ children }: { children: React.ReactNode }) {
  const [query, setQuery] = useState("");
  const [filters, setFiltersState] = useState<Filters>({});
  const [plain, setPlain] = useState<string[]>([]);
  const [today] = useState(() => new Date());
  const sets = useCounts().data?.sets ?? NO_SETS;
  const known = useMemo(() => [...new Set(sets.flatMap((s) => s.tags))], [sets]);

  // Filters arrive as a fresh object on every render of the page, so they are
  // compared by what they say rather than by identity.
  const setFilters = (f: Filters) => {
    setFiltersState((prev) => (JSON.stringify(f) === JSON.stringify(prev) ? prev : f));
  };

  const read = useMemo(() => readQuery(query, known, today, plain), [query, known, today, plain]);
  const within = useMemo(() => narrowed(filters, read), [filters, read]);
  const words = read.words;
  const key = searchParams("", within).toString();
  const narrows = [...searchParams("", { ...within, shelf: undefined }).keys()].length > 1;
  const active = words.length >= MIN || narrows;

  // Asked once typing pauses, never per keystroke. One ask is the words and the filters together.
  const asked = active ? JSON.stringify([words.length >= MIN ? words : "", key]) : "";
  const settled = useStill(asked, WORDS_MS);

  // Pages of name matches for this search; a new search starts at one.
  const [named, setNamed] = useState({ asking: settled, pages: 1 });
  const pages = named.asking === settled ? named.pages : 1;
  const typedUrl = useMemo(() => {
    if (!settled) return null;
    const [q, rest] = JSON.parse(settled) as [string, string];
    const params = new URLSearchParams(rest);
    params.set("q", q);
    params.set("names", String(pages));
    return `/api/notes/search?${params}`;
  }, [settled, pages]);
  const typedRes = useApi<Typed>(typedUrl, { keepPreviousData: true, revalidateOnFocus: false });
  const typed = active ? typedRes.data : undefined;
  const due = active && (settled !== asked || answeredNow(typedRes) === undefined);

  // The two answers are one list: what matched by name or tag, then what only
  // the note's own words matched, each note once.
  const results = useMemo(() => {
    if (!typed) return null;
    const names = typed.names?.results ?? [];
    const seen = new Set(names.map((r) => r.note.id));
    return [...names, ...typed.results.filter((r) => r.note && !seen.has(r.note.id))];
  }, [typed]);
  const more = Boolean(typed?.names?.more);
  const brain = useMemo(() => typed?.brain ?? [], [typed]);

  // By meaning: a model call, so only for words that have stopped changing, and never the same ones twice.
  const still = useStill(asked, MEANING_MS);
  const byMeaning = useApi<Typed>(meaningUrl({ asked, still, shelf: within.shelf }), {
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    revalidateIfStale: false,
    dedupingInterval: 10 * 60_000,
  });
  const meaning = useMemo(() => {
    const shown = new Set((results ?? []).map((r) => r.note.id));
    return (byMeaning.data?.results ?? []).filter((r) => r.note && !shown.has(r.note.id));
  }, [byMeaning.data, results]);
  const meaningDue = meaningUrl({ asked, still: asked, shelf: within.shelf }) !== null && (still !== asked || !answered(byMeaning));

  const value: Search = {
    query,
    setQuery,
    read,
    drop: (raw) => setQuery(without(query, raw)),
    asWords: (raw) => setPlain([...plain, raw]),
    setFilters,
    within,
    results,
    due,
    active,
    meaning,
    meaningDue,
    more,
    showMore: () => setNamed({ asking: settled, pages: pages + 1 }),
    brain,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

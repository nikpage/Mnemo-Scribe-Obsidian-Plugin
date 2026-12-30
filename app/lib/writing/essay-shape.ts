// [Writer]

import type { Outline } from "@/lib/writing/piece-shape";

/**
 * An essay the person says aloud: its outline as numbered lines, a change to
 * it worked out line by line, and which block is where. Safe for the screen;
 * the paid work is in `essay.ts`.
 */

/** The built-in type that is said aloud, block by block. */
export const ESSAY = "essay";

/** Changes to an outline asked for in words, included in the outline's price. Tapping and typing are free. */
export const CHANGES_INCLUDED = 10;

/** The longest one block's recording runs; more is another take on the same block. */
export const TAKE_SECONDS = 10 * 60;

/** The most a direction, a spoken change or a typed block may hold. */
export const SAID_MAX = { direction: 2000, change: 1000, about: 1500, block: 20_000, brief: 4000 } as const;

/** What an essay may collect: how many things, how many in one go, a passage's length, and how much of them an outline is told, each and together. */
export const ITEMS = { most: 200, atOnce: 60, quote: 8000, each: 8000, chars: 60_000 } as const;

/** Talking it through: the most collected notes a question reads in full, and the longest a question may be. */
export const TALK = { notes: 40, question: 700 } as const;

/** One question the essay was talked through with, and what the person answered (`writing_takes`, their `section` the question's id). */
export type Exchange = { id: string; question: string | null; status: "running" | "done" | "failed"; skipped: boolean; error: string | null; started_at: string; created_at: string; answer: string; /** An answer in use has no words yet. */ waiting: boolean };

/** One thing collected for an essay, as the screen gets it: `text` what Mnemo wrote there, `notes` how many notes it is or rests on. */
export type Item = { id: string; ref: string; quote: string; created_at: string; title: string; text: string; notes: number; at: string | null; gone: boolean };

/** Where an essay is, worked out from what it holds, never set by hand. */
export const STAGES = ["collecting", "talking", "outlined", "saying", "finished"] as const;
export type Stage = (typeof STAGES)[number];

/** What a piece holds, as far as its stage goes. */
export type Holds = {
  final_at?: string | null;
  /** An outline stands. */
  outlined: boolean;
  /** Sections with words of how many; an essay's only. */
  blocks?: { done: number; of: number };
  /** Questions it was talked through with that have an answer. */
  answers?: number;
  /** Things collected. */
  items?: number;
  brief?: string;
  stage: "outline" | "piece";
  status: "running" | "done" | "failed";
  unkept?: string[] | null;
  /** Put together from its blocks as said. */
  said?: boolean;
  /** Saved as a note, and that note marked published. */
  note?: { id: string; published: boolean } | null;
};

/** The furthest it has come: final, else something said, else an outline, else a question answered, else collecting. A piece the AI wrote (`essay` false) is finished once written. */
export function stageOf(p: Holds, essay = true): Stage {
  const written = p.stage === "piece" && p.status === "done" && !p.unkept?.length;
  if (p.final_at || (written && !p.said)) return "finished";
  if (!essay) return p.stage === "piece" ? "saying" : "outlined";
  if (p.said || p.blocks?.done) return "saying";
  if (p.outlined) return "outlined";
  return p.answers ? "talking" : "collecting";
}

/** What it is waiting for: a string's key and its number. */
export type Waits = { key: "waitsRunning" | "waitsFailed" | "waitsAnything" | "waitsOutline" | "waitsOutlineOf" | "waitsAnswers" | "waitsSay" | "waitsLeft" | "waitsTogether" | "waitsCheck" | "waitsFinal" | "waitsSave" | "waitsPublish" | "waitsNothing"; n: number };

export function waitsFor(p: Holds, essay = true): Waits {
  const left = p.blocks ? p.blocks.of - p.blocks.done : 0;
  if (p.status === "running") return { key: "waitsRunning", n: 0 };
  if (p.status === "failed") return { key: "waitsFailed", n: 0 };
  switch (stageOf(p, essay)) {
    case "collecting":
      return p.items ? { key: "waitsOutlineOf", n: p.items } : { key: p.brief?.trim() ? "waitsOutline" : "waitsAnything", n: 0 };
    case "talking":
      return { key: "waitsAnswers", n: p.answers ?? 0 };
    case "outlined":
      return { key: "waitsSay", n: p.blocks?.of ?? 0 };
    case "saying":
      if (p.unkept?.length) return { key: "waitsCheck", n: p.unkept.length };
      if (left > 0) return { key: "waitsLeft", n: left };
      return { key: p.said && p.stage === "piece" ? "waitsFinal" : "waitsTogether", n: 0 };
    case "finished":
      return { key: !p.note ? "waitsSave" : p.note.published ? "waitsNothing" : "waitsPublish", n: 0 };
  }
}

/** How many ideas for an essay are shown: from the recent notes first, then from older ones; a run with fewer than `least` failed. */
export const IDEAS = { recent: 5, older: 2, least: 3 } as const;

/** An idea for an essay (`ideas.ts`): the thought, what sets it off, one thing from outside the notes, the question it turns on, the person's own words behind it. */
export type Idea = { claim: string; spark: string; beyond: string; ask: string; quotes: { id: string; quote: string }[]; older: boolean };

/** What an outline is asked for when an essay starts from an idea; what the person says to it comes last and wins. */
export function briefOf(idea: Pick<Idea, "claim" | "spark" | "beyond" | "ask">, mine = ""): string {
  const own = mine.trim() ? `\n\nWhat the author says to it, in their own words:\n${mine.trim()}` : "";
  const given = [idea.claim, idea.spark, idea.beyond, idea.ask].filter(Boolean).join("\n\n");
  return given.slice(0, Math.max(400, 4000 - own.length)) + own.slice(0, 3600);
}

export type Section = Outline["sections"][number];

/** Why an outline is as it is (`writing_versions.why`). */
export const WHYS = ["drafted", "again", "typed", "said", "restored"] as const;
export type Why = (typeof WHYS)[number];
export type Version = { id: string; outline: Outline; why: Why; words: string | null; created_at: string };

/** One recording of one block, as the screen gets it. */
export type Take = {
  id: string;
  section: string;
  used: boolean;
  /** False for a block typed. */
  audio: boolean;
  seconds: number | null;
  status: "sent" | "transcribing" | "done" | "failed";
  text: string | null;
  created_at: string;
};

/** A block as shaped into the essay. */
export type Block = { section: string; heading: string; text: string; unkept: string[] | null };

/** A section's points, one a line, their bullets left off. */
export function pointsOf(says: string): string[] {
  return says.split("\n").map((x) => x.replace(/^\s*(?:[-*•–]|\d+[.)])\s+/, "").trim()).filter(Boolean);
}

export type Line = { n: number; text: string };

/** The outline as it is read and named aloud: headings H1, H2…, and every line under them numbered straight through. */
export function numbered(outline: Outline): { h: number; section: Section; lines: Line[] }[] {
  let n = 0;
  return outline.sections.map((section, i) => ({ h: i + 1, section, lines: pointsOf(section.says).map((text) => ({ n: ++n, text })) }));
}

/**
 * Every section with an id of its own, which its recordings hang on. An
 * outline from before this has none: read, it is given the same ones each
 * time; kept (`fresh`), a new section gets one that is never used again.
 */
export function withIds(outline: Outline, fresh?: () => string): Outline {
  const seen = new Set<string>();
  return {
    ...outline,
    sections: outline.sections.map((s, i) => {
      const id = s.id && !seen.has(s.id) ? s.id : (fresh?.() ?? `old-${i + 1}`);
      seen.add(id);
      return { ...s, id };
    }),
  };
}

/** The outline as the model answers a change: what stays is named by its number, so no word of it can drift. */
export type ChangedOutline = {
  title: string;
  sections: { keep: number; heading: string; words: number; lines: { line: number; text: string }[]; ask: string[] }[];
};

/**
 * A change laid over the outline it was asked of. A line named by its number
 * is that line, word for word unless new words came with it; a section named
 * by its heading's number keeps its id, so its recordings stay with it. A
 * section left with no lines goes. Null when nothing is left, or nothing changed.
 */
export function applyChange(outline: Outline, change: ChangedOutline, fresh: () => string): Outline | null {
  const before = numbered(outline);
  const lineAt = new Map(before.flatMap((s) => s.lines.map((l) => [l.n, l.text] as const)));
  const usedLines = new Set<number>();
  const usedSections = new Set<number>();
  const usual = Math.round(outline.sections.reduce((sum, s) => sum + s.words, 0) / outline.sections.length);
  const sections: Section[] = [];
  for (const s of change.sections) {
    const kept = !usedSections.has(s.keep) ? before[s.keep - 1]?.section : undefined;
    if (kept) usedSections.add(s.keep);
    const lines: string[] = [];
    for (const l of s.lines) {
      const old = usedLines.has(l.line) ? undefined : lineAt.get(l.line);
      if (old !== undefined) usedLines.add(l.line);
      const text = l.text.replace(/\s+/g, " ").trim() || old;
      if (text) lines.push(text);
    }
    const heading = s.heading.replace(/\s+/g, " ").trim() || kept?.heading || "";
    if (!heading || !lines.length) continue;
    const words = s.words >= 30 ? Math.min(20_000, s.words) : (kept?.words ?? Math.max(30, usual));
    const ask = s.ask.map((q) => q.trim()).filter(Boolean).slice(0, 3);
    sections.push({ ...(kept ?? {}), id: kept?.id ?? fresh(), heading, says: lines.join("\n").slice(0, 4000), words, ask: kept ? kept.ask : ask });
  }
  if (!sections.length || sections.length > 30) return null;
  const next = { title: change.title.trim().slice(0, 200) || outline.title, sections };
  return same(outline, next) ? null : next;
}

/** Whether two outlines say the same, in the same order. */
export function same(a: Outline, b: Outline): boolean {
  const said = (o: Outline) => JSON.stringify([o.title, o.sections.map((s) => [s.id, s.heading, s.words, pointsOf(s.says)])]);
  return said(a) === said(b);
}

export type Mark = "new" | "moved" | null;

/** The places in `list` left standing when the fewest are said to have moved: the longest run still in order. */
function still(list: number[]): Set<number> {
  const best = list.map(() => 1);
  const from = list.map(() => -1);
  for (let i = 0; i < list.length; i++) {
    for (let j = 0; j < i; j++) if (list[j] < list[i] && best[j] + 1 > best[i]) [best[i], from[i]] = [best[j] + 1, j];
  }
  const out = new Set<number>();
  for (let i = best.indexOf(Math.max(0, ...best)); i >= 0; i = from[i]) out.add(i);
  return out;
}

/** What a change did, to be seen before it is kept: each heading and line new, moved or as it was, and what went. */
export function changesOf(before: Outline, after: Outline): { sections: { heading: Mark; lines: Mark[] }[]; gone: string[] } {
  const was = before.sections.flatMap((s) => pointsOf(s.says).map((text) => ({ text, section: s.id })));
  const taken = new Set<number>();
  const flat = after.sections.flatMap((s) =>
    pointsOf(s.says).map((text) => {
      const same = (home: boolean) => was.findIndex((l, i) => !taken.has(i) && l.text === text && (!home || l.section === s.id));
      const at = same(true) >= 0 ? same(true) : same(false);
      if (at >= 0) taken.add(at);
      return { at, home: at >= 0 && was[at].section === s.id };
    })
  );
  const found = flat.map((l, i) => ({ ...l, i })).filter((l) => l.at >= 0);
  const stood = still(found.map((l) => l.at));
  const lineMark = new Map<number, Mark>(found.map((l, k) => [l.i, l.home && stood.has(k) ? null : "moved"]));
  const kept = after.sections.map((s) => before.sections.findIndex((b) => b.id === s.id)).map((at, i) => ({ at, i })).filter((s) => s.at >= 0);
  const stoodSections = still(kept.map((s) => s.at));
  let n = 0;
  return {
    sections: after.sections.map((s, i) => {
      const k = kept.findIndex((x) => x.i === i);
      const heading: Mark = k < 0 || before.sections[kept[k].at].heading !== s.heading ? "new" : stoodSections.has(k) ? null : "moved";
      return { heading, lines: pointsOf(s.says).map(() => (lineMark.has(n) ? lineMark.get(n++)! : (n++, "new"))) };
    }),
    gone: [
      ...before.sections.filter((s) => !after.sections.some((x) => x.id === s.id)).map((s) => s.heading),
      ...was.filter((_, i) => !taken.has(i)).map((l) => l.text),
    ],
  };
}

/** One list with its item at `from` moved to stand before what was at `to`. */
export function moved<T>(list: T[], from: number, to: number): T[] {
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to > from ? to - 1 : to, 0, item);
  return next;
}

/** Line `n` moved to stand first (`first`) or last in section `to`, or before line `before`; a section left empty keeps its heading as its line. */
export function moveLine(outline: Outline, n: number, to: { before: number } | { section: number }): Outline {
  const all = numbered(outline).map((s) => ({ ...s, lines: [...s.lines] }));
  const from = all.find((s) => s.lines.some((l) => l.n === n));
  if (!from || ("before" in to && to.before === n)) return outline;
  const line = from.lines.find((l) => l.n === n)!;
  from.lines = from.lines.filter((l) => l.n !== n);
  if ("before" in to) {
    const home = all.find((s) => s.lines.some((l) => l.n === to.before));
    if (!home) return outline;
    home.lines.splice(home.lines.findIndex((l) => l.n === to.before), 0, line);
  } else all[to.section]?.lines.push(line);
  return { ...outline, sections: all.map((s) => ({ ...s.section, says: s.lines.map((l) => l.text).join("\n") || s.section.heading })) };
}

/** A section's points replaced; none left keeps its heading as its one line, so the section stands. */
export function withPoints(outline: Outline, index: number, points: string[]): Outline {
  const kept = points.map((p) => p.replace(/\s+/g, " ").trim()).filter(Boolean);
  return { ...outline, sections: outline.sections.map((s, i) => (i === index ? { ...s, says: (kept.join("\n") || s.heading).slice(0, 4000) } : s)) };
}

/** What a block says: the takes it uses, in the order they were recorded, joined. */
export function wordsSaid(takes: Pick<Take, "section" | "used" | "status" | "text" | "created_at">[], section: string): string {
  return takes
    .filter((x) => x.section === section && x.used && x.status === "done" && x.text?.trim())
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
    .map((x) => x.text!.trim())
    .join("\n\n");
}

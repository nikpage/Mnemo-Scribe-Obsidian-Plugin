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
export const SAID_MAX = { direction: 2000, change: 1000, block: 20_000 } as const;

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

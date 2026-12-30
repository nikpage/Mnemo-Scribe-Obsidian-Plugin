// [Guru]

import { normalizeTags } from "@/lib/note/filing";
import { type Kind as NoteKind, readKinds } from "@/lib/note/kinds";
import { type Trail, pickOf } from "@/lib/note/what-next-target";

/**
 * Think's address: what it opens on, spelled once. A tag view, a note, the
 * map's trail and a question typed in Search each lead to the same page, which
 * reads back from the address what it starts with; the plugins, which have no
 * address bar, read the same words from the link pressed.
 */

/** A question brought from Search: its words and the filters it was typed under. */
export type AskStart = { q: string; tags: string[]; kinds?: NoteKind[]; from: string | null; to?: string | null; language: string | null; actions: boolean };

export interface ThinkStart {
  /** The tags the notes start from, and those struck through. */
  tags?: string[];
  struck?: string[];
  /** Only these notes. */
  alone?: boolean;
  /** A note's id the reading is centred on. */
  note?: string;
  /** The map's trail. */
  pick?: Trail;
  ask?: AskStart;
}

export const THINK = "/think";

export function thinkHref(start: ThinkStart = {}): string {
  const p = new URLSearchParams();
  const { ask, pick } = start;
  const tags = normalizeTags(ask ? ask.tags : (start.tags ?? []));
  if (tags.length) p.set("tags", tags.join(","));
  if (start.struck?.length) p.set("off", start.struck.join(","));
  if (start.alone) p.set("alone", "1");
  if (start.note) p.set("note", start.note);
  if (pick?.notes.length) p.set("notes", pick.notes.join(","));
  if (pick?.tags.length) p.set("any", pick.tags.join(","));
  if (ask) {
    p.set("q", ask.q);
    if (ask.kinds?.length) p.set("kinds", ask.kinds.join(","));
    if (ask.from) p.set("from", ask.from);
    if (ask.to) p.set("to", ask.to);
    if (ask.language) p.set("language", ask.language);
    if (ask.actions) p.set("actions", "1");
  }
  return p.size ? `${THINK}?${p}` : THINK;
}

export function readThink(p: { get(key: string): string | null }): ThinkStart {
  const list = (key: string) => normalizeTags((p.get(key) || "").split(","));
  const q = p.get("q")?.trim();
  const pick = pickOf({ notes: (p.get("notes") || "").split(","), tags: list("any") });
  const note = p.get("note");
  return {
    tags: list("tags"),
    struck: list("off"),
    alone: p.get("alone") === "1",
    ...(note ? { note } : {}),
    ...(pick ? { pick } : {}),
    ...(q ? { ask: { q, tags: list("tags"), kinds: readKinds(p.get("kinds")), from: p.get("from"), to: p.get("to"), language: p.get("language"), actions: p.get("actions") === "1" } } : {}),
  };
}

// [Librarian]

import { normalizeTags } from "@/lib/note/filing";
import { moveTo } from "@/lib/note/in-place";

/**
 * The set of tags the map starts from and hands to Think, spelled in the
 * address: `/search?view=map&set=food,shoes&off=history`. `set` are the tags in
 * play, `off` the ones struck through (kept in view, read as nothing). One
 * spelling per set: tags normalised and sorted, a tag in both is struck.
 */
export interface WebSet {
  live: string[];
  struck: string[];
}

const list = (raw: string | null) => normalizeTags((raw || "").split(",")).sort();

export function readWebSet(set: string | null, off: string | null): WebSet {
  const struck = list(off);
  return { live: list(set).filter((tag) => !struck.includes(tag)), struck };
}

/** The address's query for a set, empty when it holds nothing. */
export function webSetQuery(s: WebSet): string {
  const p = new URLSearchParams();
  const struck = list(s.struck.join(","));
  const live = list(s.live.join(",")).filter((tag) => !struck.includes(tag));
  if (live.length) p.set("set", live.join(","));
  if (struck.length) p.set("off", struck.join(","));
  return p.toString().replace(/%2C/g, ",");
}

/** A tag tapped in the left list: out of the set (live or struck) if it is in it, else in as a live anchor. */
export function toggleInSet(s: WebSet, tag: string): WebSet {
  return s.live.includes(tag) || s.struck.includes(tag)
    ? { live: s.live.filter((x) => x !== tag), struck: s.struck.filter((x) => x !== tag) }
    : { live: [...s.live, tag], struck: s.struck };
}

/** Search with its map showing. */
export const MAP = "/search?view=map";

/** The map centred on a note, or on the notes a thing rests on (`lib/note/ref.ts`): "Show on map". */
export const refMapHref = (ref: string): string =>
  ref.startsWith("note:") ? `${MAP}&note=${encodeURIComponent(ref.slice(5))}` : ref.startsWith("tag:") ? webSetHref({ live: [ref.slice(4)], struck: [] }) : `${MAP}&on=${encodeURIComponent(ref)}`;

/** Where the map opens for a set; an emptied set is `set=`, not a bare address, which would bring the remembered set back. */
export function webSetHref(s: WebSet): string {
  return `${MAP}&${webSetQuery(s) || "set="}`;
}

/** What the map was opened on when last looked at, and whether the words were just cleared for it. */
export type Asked = { anchor: string; clearing: boolean };

/**
 * Which goes when words or a tag are asked for while the map is on something (`anchor`; "" for nothing): the
 * later of the two stays. "words": the map was just opened on something. "map": the words came after, or came
 * in the same address (`own`). Null: nothing to settle.
 */
export function letGoOf(was: Asked | null, now: { anchor: string; asking: boolean; own: boolean }): "words" | "map" | null {
  if (!now.asking || !now.anchor) return null;
  if (was?.anchor === now.anchor) return was.clearing ? null : "map";
  return !was && now.own ? "map" : "words";
}

/** The picture to show next: the one on screen until a different search's is whole. The same search answered again never redraws the map; off the map it follows the list. */
export function nextDrawn<T extends { key: string }>(drawn: T | null, wanted: T | null, map: boolean): T | null {
  if (!wanted) return drawn;
  if (drawn && (map ? drawn.key === wanted.key : JSON.stringify(drawn) === JSON.stringify(wanted))) return drawn;
  return wanted;
}

const KEPT = "scribe-web-set";

/** This device's last set, as an address query; empty when none or storage is unavailable. */
export function rememberedWebSet(): string {
  try {
    const p = new URLSearchParams(localStorage.getItem(KEPT) || "");
    return webSetQuery(readWebSet(p.get("set"), p.get("off")));
  } catch {
    return "";
  }
}

export function rememberWebSet(query: string): void {
  try {
    localStorage.setItem(KEPT, query);
  } catch {
    // Private window or blocked storage: the set still lives in the address.
  }
}

/**
 * A set chosen on the map, changed where it is: the address moves and the page redraws from it (Next keeps
 * `useSearchParams` in step with `history`), asking the server nothing. Followed as a link, every new set was
 * an address never seen before, fetched from the server for seconds before the picture moved. A click with a
 * key held (a new tab, a new window) stays a link.
 */
export function goInPlace(ev: { preventDefault(): void; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean; button: number }, href: string): void {
  if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || ev.button !== 0) return;
  ev.preventDefault();
  moveTo(href);
}

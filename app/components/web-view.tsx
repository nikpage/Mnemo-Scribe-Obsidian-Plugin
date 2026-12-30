"use client";

// [Librarian, Guru]
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import useSWR, { preload } from "swr";
import { useRouter } from "next/navigation";
import { thinkHref } from "@/lib/note/think";
import { allAnswered, answered, answeredNow, api, useApi } from "@/lib/api";
import { useLang } from "@/hooks/use-lang";
import { formatDateShort, formatFactDate } from "@/lib/format";
import { type Walk, type WalkEdge, type WalkNode, type WalkStore, type Centre, WALK_STORE_URL, ALL_TAG, buildWalk, inputOf, oneStep } from "@/lib/note/walk";
import { type Layout, type Side, SIDE_GAP, SIDE_MIN, SIDE_W, layoutWalk, markAt, pictureWidth } from "@/lib/note/walk-layout";
import { type Share, type Picture, mergeWalks } from "@/lib/note/walk-set";
import { CLUSTER_MIN_NODES, type Meaning, type Tie } from "@/lib/note/walk-clusters";
import { meaningFrom } from "@/lib/note/walk-meaning";
import { LEVEL_WIDTH, type Row, connectionsOf, drawOrder, isStruck, levelColour, levelOfRing, listOf, isMade, nameOf, setAllLabel, shownOf } from "@/lib/note/walk-levels";
import { ShareGlyph, ShareMark, WalkList } from "@/components/walk-list";
import { AddToButton } from "@/components/add-to";
import { NoteLink } from "@/components/note-link";
import { PHRASE } from "@/components/note-links";
import { Button, Cost, Notice, Pill, Reveal } from "@/components/ui";
import { showPicture } from "@/lib/note/web-picture";
import type { WebSet } from "@/lib/note/web-set";
import { BRAIN_VIEWS, type BrainView, brainOnly, withBrain } from "@/lib/note/walk-brain";
import { type Kind, pickOf, readingOf } from "@/lib/note/what-next-target";
import { JOB_LABEL, ReadingById, quoteUrl } from "@/components/what-next";
import type { Quote } from "@/components/reading-prose";

/**
 * The walk (`lib/note/walk.ts`): the notes a few steps out from one tag or
 * note, time running along one axis, a tag's size its notes. Hover a thing and
 * what it touches stays lit, with its summary or its reason beside it; tap a
 * thing to walk there and the picture glides to the new neighbourhood. Drawn
 * as SVG so that the app and both plugins' panels draw the same picture. Beside
 * it (under it on a phone, one swipe away) a list of the same walk, whose rows
 * light and walk the picture. Three levels, three colours (`walk-levels.ts`).
 * Brain outputs can be drawn too, beside the notes they read or in their place
 * (`walk-brain.ts`), each a circle that opens the output under the picture;
 * the notes they quote are diamonds.
 * Free of Next and server code.
 */

type Where = Centre;
type T = ReturnType<typeof useLang>["t"];
type Lang = ReturnType<typeof useLang>["lang"];

/** One request for the walks of a set; a tag no note carries any more is left out, and only when none is left does it fail. */
const walksKey = (urls: string[]) => `walks:${urls.join("|")}`;
async function fetchWalks(key: string): Promise<Walk[]> {
  let failed: unknown;
  const got = await Promise.all(
    key
      .slice("walks:".length)
      .split("|")
      .map((u) => api<Walk>(u).catch((e: unknown) => ((failed ??= e), null))),
  );
  const walks = got.filter((w): w is Walk => !!w);
  if (!walks.length) throw failed;
  return walks;
}
/** The notes of a picture whose likeness is wanted; none for several anchors (they are the bands) or a walk too small to group. */
function meaningIdsOf(w: Walk | null, multi: boolean): string[] {
  if (!w || multi || w.nodes.length < CLUSTER_MIN_NODES) return [];
  const ids = w.nodes.flatMap((n) => (n.kind === "note" ? [n.note.id] : [])).sort();
  return ids.length > 1 ? ids : [];
}
/** Asked of the server only when the store is too large to hold in the browser; otherwise worked out from its copy. */
const meaningUrlOf = (w: Walk | null, multi: boolean): string | null => {
  const ids = meaningIdsOf(w, multi);
  return ids.length ? `/api/notes/walk-meaning?ids=${encodeURIComponent(ids.join(","))}` : null;
};
const url = (at: Where | null) => (!at ? "/api/notes/walk" : "tag" in at ? `/api/notes/walk?tag=${encodeURIComponent(at.tag)}` : "found" in at ? `/api/notes/walk?found=${at.found.join(",")}` : `/api/notes/walk?note=${encodeURIComponent(at.note)}`);
type Walkable = Exclude<WalkNode, { kind: "brain" }>;
const whereOf = (n: Walkable): Where => (n.kind === "tag" ? { tag: n.name } : { note: n.note.id });
/** The functions a Brain output can be, in the Brain panel's order. */
const JOBS_SHOWN: Kind[] = ["picture", "log", "inspiration", "next-best", "study"];
const VIEW_LABEL = {
  off: { label: "walkBrainOff", tip: "tipWalkBrainOff" },
  with: { label: "walkBrainWith", tip: "tipWalkBrainWith" },
  only: { label: "walkBrainOnly", tip: "tipWalkBrainOnly" },
} as const;
/** A note a drawn Brain output quotes or names: a diamond. */
const diamond = (r: number) => `M0 ${-r} L${r} 0 L0 ${r} L${-r} 0 Z`;
/** Slow in, quick through the middle, slow out: no jolt at the start, no long tail at the end. */
const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const GLIDE_MS = 520;
const NO_TAGS: string[] = [];
const DIM = 0.07;
/** How long a pointer must rest on a bubble before it lights, and how long after leaving the picture before it lets go. */
const REST_MS = 90;
const LET_GO_MS = 400;
/** The box under the picture holds one fixed height, so what it says never moves the legend; long lists scroll inside it. */
const STRIP_H = 176;
/** Past this share of the Brain's aim the trail is near its limit; past the whole aim the Brain reads passages chosen from it. */
const NEAR = 0.8;

function wantsStill(): boolean {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

type Mode = "stay" | "enter" | "leave";
type Drawn = { node: WalkNode; x0: number; y0: number; x1: number; y1: number; r: number; named: Side | null; label: string; mode: Mode };
type Scene = { nodes: Map<string, Drawn>; edges: Map<string, { edge: WalkEdge; mode: Mode }>; walk: Walk; layout: Layout; /** The centre moved, so the picture rings once. */ moved: boolean; /** Whether it glides to its places; the first drawing and reduced motion do not. */ animate: boolean };

/**
 * What is on the screen and where it is going. A new walk keeps what both
 * share gliding from where it was, grows what is new out of the thing it was
 * reached from, and fades what has gone.
 */
function useGlide(walk: Walk | null, layout: Layout | null) {
  const [scene, setScene] = useState<Scene | null>(null);
  const [k, setK] = useState(1);
  const [reduced] = useState(wantsStill);

  // A new walk (or a new size) replaces the picture while it is being drawn, from where everything is
  // right now, even part-way through a move. The very first drawing, and a reload, never move.
  if (walk && layout && (!scene || scene.walk !== walk || scene.layout !== layout)) {
    const still = reduced || !scene;
    const e0 = ease(k);
    const shown = new Map<string, { x: number; y: number }>();
    for (const [id, d] of scene?.nodes ?? []) shown.set(id, { x: d.x0 + (d.x1 - d.x0) * e0, y: d.y0 + (d.y1 - d.y0) * e0 });

    const nodes = new Map<string, Drawn>();
    const centre = layout.placed.get(walk.centre);
    for (const node of walk.nodes) {
      const p = layout.placed.get(node.id)!;
      const old = shown.get(node.id);
      const start = old ?? (node.from ? (shown.get(node.from) ?? layout.placed.get(node.from)) : undefined) ?? centre ?? p;
      nodes.set(node.id, { node, x0: still ? p.x : start.x, y0: still ? p.y : start.y, x1: p.x, y1: p.y, r: p.r, named: p.named, label: p.label, mode: old ? "stay" : "enter" });
    }
    const edges = new Map<string, { edge: WalkEdge; mode: Mode }>();
    for (const edge of walk.edges) edges.set(edge.id, { edge, mode: scene?.edges.has(edge.id) ? "stay" : "enter" });
    if (scene && !still) {
      for (const [id, d] of scene.nodes) {
        if (nodes.has(id) || d.mode === "leave") continue;
        const at = shown.get(id)!;
        nodes.set(id, { ...d, x0: at.x, y0: at.y, x1: at.x, y1: at.y, mode: "leave" });
      }
      for (const [id, held] of scene.edges) if (!edges.has(id) && held.mode !== "leave") edges.set(id, { edge: held.edge, mode: "leave" });
    }
    setScene({ nodes, edges, walk, layout, moved: !!scene && scene.walk.centre !== walk.centre, animate: !still });
    setK(still ? 1 : 0);
  }

  // The clock for one move.
  useEffect(() => {
    if (!scene || !scene.animate) return;
    const from = performance.now();
    let raf = 0;
    const frame = (now: number) => {
      const x = Math.min(1, (now - from) / GLIDE_MS);
      setK(x);
      if (x < 1) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [scene]);

  return { scene, e: ease(k) };
}

/** A line from one point to another, bowed a little so lines that share an end do not stack. */
function curve(ax: number, ay: number, bx: number, by: number, bow: number): string {
  const mx = (ax + bx) / 2;
  const my = (ay + by) / 2;
  const dx = bx - ax;
  const dy = by - ay;
  return `M${ax} ${ay} Q${mx - dy * bow} ${my + dx * bow} ${bx} ${by}`;
}

/** What the map starts from: what a search found (its notes and what to call them), one note, or a set of tags. */
export type MapStart = { set?: WebSet; note?: string | null; found?: { ids: string[]; title: string } | null };

/**
 * The map, on Search's page: one picture for what it starts from. What a
 * search found hangs from one centre; a set of tags gives every anchor an
 * orange centre and a list of its own beside it; nothing is the walk from
 * every note.
 */
export function WebView({ set, note, found }: MapStart) {
  const starts: Where[] = found ? [{ found: found.ids }] : note ? [{ note }] : (set?.live ?? []).map((tag) => ({ tag }));
  return <WalkPanel startKey={JSON.stringify(starts)} foundTitle={found?.title} struck={set?.struck ?? NO_TAGS} />;
}

/**
 * The picture of a set's anchors, or of the usual centre; a walk taken since goes where it was taken, and Back returns.
 * The list's rows make the trail: the notes and tags pressed, kept across walks, each lit with what one step reaches.
 * "View this map" draws only the trail, each a centre with what one step reaches; "Use" opens Think on exactly it,
 * "Add to…" puts it in an essay.
 */
function WalkPanel({ startKey, foundTitle, struck: struckTags }: { startKey: string; foundTitle?: string; struck: string[] }) {
  const { t, lang } = useLang();
  const router = useRouter();
  setAllLabel(t("walkAll"), foundTitle ?? t("mapFound"));
  const struck = useMemo(() => new Set(struckTags), [struckTags]);
  const anchors = useMemo(() => JSON.parse(startKey) as Where[], [startKey]);
  const [at, setAt] = useState<Where | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  // The bubble just chosen, marked at once while its walk is on the way.
  const [chosen, setChosen] = useState<string | null>(null);
  const [trail, setTrail] = useState<{ at: Where | null; map: Where[] | null; name: string }[]>([]);
  // The trail, in the order pressed, and whether the picture is of it alone.
  const [picks, setPicks] = useState<Walkable[]>([]);
  const [map, setMap] = useState<Where[] | null>(null);
  const [seen, setSeen] = useState(startKey);
  // Brain outputs: none, with the notes, or in their place; one function or any; the one opened under the picture.
  const [view, setView] = useState<BrainView>("off");
  const [job, setJob] = useState<Kind | null>(null);
  const [opened, setOpened] = useState<string | null>(null);
  // The reading last opened, still shown while it folds away.
  const [reading, setReading] = useState<string | null>(null);
  if (opened && opened !== reading) setReading(opened);
  // A new set starts from itself: a walk taken from the old one is let go.
  if (seen !== startKey) {
    setSeen(startKey);
    setAt(null);
    setMap(null);
    setTrail([]);
    setChosen(null);
    setPicked(null);
    setOpened(null);
  }
  // The walk is worked out here from a slim copy of the store (names, dates, tags, links; no text), so a
  // click needs no server. A store too large to send is walked by the server, one click at a time.
  // The picture holds the copy it first settled on: a write from another window or device (typing, a click
  // there) refreshes the store underneath, and must not redraw a picture the person is looking at.
  const live = useApi<WalkStore>(WALK_STORE_URL, { revalidateOnFocus: false, revalidateOnReconnect: false, keepPreviousData: true });
  const [held, setHeld] = useState<WalkStore | undefined>(undefined);
  const [settled, setSettled] = useState(false);
  if (!settled && live.data) {
    if (live.data !== held) setHeld(live.data);
    if (!live.isValidating) setSettled(true);
  }
  const store = { data: held, error: live.error };
  const serverMode = store.data?.more === true;
  const starts: Where[] = useMemo(() => map ?? (at ? [at] : anchors), [map, at, anchors]);
  const asked = starts.length ? starts.map(url) : [url(null)];
  const remote = useSWR<Walk[]>(serverMode ? walksKey(asked) : null, fetchWalks, { keepPreviousData: true, revalidateOnFocus: false, revalidateOnReconnect: false });
  const input = useMemo(() => (store.data && !store.data.more ? inputOf(store.data) : null), [store.data]);
  const brain = useMemo(() => store.data?.brain ?? [], [store.data]);
  // The trail's map keeps each centre and what one step reaches.
  const cut = useMemo(() => (map ? oneStep : (w: Walk) => w), [map]);
  const here = useMemo(() => {
    if (!input) return null;
    // A set's tag no note carries any more is left out; with none left the picture is of every note.
    let walks = starts.map((c) => buildWalk(input, c)).filter((w): w is Walk => !!w);
    if (!walks.length) {
      const w = buildWalk(input, { tag: ALL_TAG });
      walks = w ? [w] : [];
    }
    return walks.length ? mergeWalks(walks.map((w) => withBrain(cut(w), brain, view, job))) : null;
  }, [input, starts, cut, brain, view, job]);
  const res = serverMode ? remote : store;
  const wanted = useMemo(() => (serverMode ? (remote.data?.length ? mergeWalks(remote.data.map((w) => withBrain(cut(w), brain, view, job))) : null) : here), [serverMode, remote.data, here, cut, brain, view, job]);
  // Which notes read alike is part of how the picture is laid out, so a picture is drawn only once that has
  // answered (or failed, when it is drawn without), and the one before stays until then: nothing lands late and moves it.
  const asking = serverMode && wanted ? meaningUrlOf(wanted.walk, wanted.anchors.length > 1) : null;
  const meaning = useApi<Meaning>(asking, { revalidateOnFocus: false, revalidateOnReconnect: false });
  const [shown, setShown] = useState<{ pic: Picture; ties: Tie[] } | null>(null);
  if (wanted && (!asking || answered(meaning)) && shown?.pic !== wanted) {
    const ties = asking ? (meaning.data?.ties ?? []) : meaningFrom(held?.neighbours ?? [], meaningIdsOf(wanted.walk, wanted.anchors.length > 1)).ties;
    setShown({ pic: wanted, ties });
  }
  const full = wanted ? (shown?.pic ?? null) : null;
  const ties = shown?.ties;
  // Brain only: laid out with the notes (so tags keep their place in time), drawn and listed without them.
  const pic = useMemo(() => (full && view === "only" ? { ...full, walk: brainOnly(full.walk), walks: full.walks.map(brainOnly) } : full), [full, view]);
  const walk = pic?.walk ?? null;
  const multi = !!pic && pic.anchors.length > 1;

  // The first sentence of each note shown, asked for the notes in view; the picture never waits on it.
  const noteIds = useMemo(() => (walk && !serverMode ? walk.nodes.flatMap((n) => (n.kind === "note" ? [n.note.id] : [])).sort().join(",") : ""), [walk, serverMode]);
  const lines = useApi<{ summaries: Record<string, string> }>(noteIds ? `/api/notes/walk-summaries?ids=${encodeURIComponent(noteIds)}` : null, {
    keepPreviousData: true,
    revalidateOnFocus: false,
  });
  const summaryOf = (n: Extract<WalkNode, { kind: "note" }>) => n.summary ?? lines.data?.summaries[n.note.id] ?? null;

  const [stage, setStage] = useState<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!stage) return;
    const measure = () => setWidth(Math.round(stage.clientWidth));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(stage);
    return () => ro.disconnect();
  }, [stage]);
  const height = width >= 640 ? Math.max(420, Math.min(720, Math.round(width * 0.52))) : Math.max(480, Math.min(780, Math.round(width * 1.4)));

  // Whether there is room for the list beside the picture, measured before the first paint.
  const [outer, setOuter] = useState<HTMLDivElement | null>(null);
  const [room, setRoom] = useState(0);
  useLayoutEffect(() => {
    if (!outer) return;
    const measure = () => setRoom(Math.round(outer.clientWidth));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(outer);
    return () => ro.disconnect();
  }, [outer]);
  const beside = room >= SIDE_MIN;
  // Narrow: the picture and the list are two pages side by side, swiped between.
  const pager = useRef<HTMLDivElement | null>(null);
  const [page, setPage] = useState(0);
  const showPage = (n: number) => {
    const el = pager.current;
    if (el) el.scrollTo({ left: n * el.clientWidth, behavior: wantsStill() ? "auto" : "smooth" });
    setPage(n);
  };

  const layout = useMemo(() => (full && width > 0 ? layoutWalk(full.walk, width, height, multi ? { ids: full.anchors, reach: full.reach } : undefined, ties) : null), [full, multi, width, height, ties]);
  // The notes the drawn outputs quote or name, marked as diamonds.
  const quoted = useMemo(() => new Set((walk?.nodes ?? []).flatMap((n) => (n.kind === "brain" ? n.brain.quoted.map((id) => `n:${id}`) : []))), [walk]);
  const { scene, e } = useGlide(walk, layout);

  const [hover, setHover] = useState<string | null>(null);
  // What the box under the picture describes: the last thing pointed at, held while the pointer travels to
  // the box, and let go (back to the centre) once the pointer has left the picture, the list and the box.
  const [kept, setKept] = useState<string | null>(null);
  const touch = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelAim = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  /** Lights `id` after the pointer has rested on it; crossing a crowd lights nothing on the way. */
  const aim = (id: string | null, wait: number, ahead?: Where) => {
    cancelAim();
    timer.current = setTimeout(() => {
      setHover(id);
      if (id === null) setKept(null);
      // What a click here would show is asked for now, so the click has nothing to wait on.
      if (ahead) void preload(walksKey([url(ahead)]), fetchWalks);
    }, wait);
  };
  useEffect(() => cancelAim, []);

  // What is lit: the bubble pointed at and what touches it, else the trail and what touches it.
  // Something that is not in this picture lights nothing.
  const lit = useMemo(() => {
    if (!walk) return null;
    const pointed = hover ?? picked;
    const ids = (pointed ? [pointed] : picks.map((p) => p.id)).filter((id) => walk.nodes.some((n) => n.id === id));
    if (!ids.length) return null;
    const from = new Set(ids);
    const nodes = new Set<string>(ids);
    const edges = new Set<string>();
    for (const x of walk.edges) {
      if (!from.has(x.a) && !from.has(x.b)) continue;
      edges.add(x.id);
      nodes.add(x.a).add(x.b);
    }
    return { id: ids[ids.length - 1], nodes, edges };
  }, [hover, picked, picks, walk]);

  // The trail as the Brain reads it, and its price: free to ask, the Brain reads exactly these.
  const pick = useMemo(() => pickOf({ notes: picks.flatMap((p) => (p.kind === "note" ? [p.note.id] : [])), tags: picks.flatMap((p) => (p.kind === "tag" ? [p.name] : [])) }), [picks]);
  const priced = pick ? readingOf({ kind: "picture", topics: [], narrow: { only: [], not: [], from: "", to: "", alone: true, pick } }) : null;
  const quote = useApi<Quote>(priced ? quoteUrl(priced.scope, priced.target) : null, { keepPreviousData: true });
  const price = answeredNow(quote);

  if (lit && lit.id !== kept) setKept(lit.id);

  // The left tag list wears this walk's colours for the tags it shows.
  useEffect(() => {
    if (!walk) return;
    showPicture("picture", new Map(walk.nodes.flatMap((n) => (n.kind === "tag" ? [[n.name, n.ring] as [string, number]] : []))));
    return () => showPicture("picture", null);
  }, [walk]);

  if (!allAnswered(res)) return null;

  if (!walk || !scene) {
    const gone = res.error && typeof res.error === "object" && "status" in res.error && (res.error as { status: number }).status === 404;
    const empty = !res.error && !wanted;
    return (
      <div ref={setOuter}>
        <h2 className="mb-2 text-2xl font-bold">{t("webTitle")}</h2>
        {res.error || empty ? <Notice tone={empty || gone ? "info" : "error"}>{empty || gone ? t("webEmpty") : t("webFailed")}</Notice> : <div ref={setStage} style={{ width: pictureWidth(room), border: "1px solid transparent" }} />}
      </div>
    );
  }

  const centre = walk.nodes.find((n) => n.id === walk.centre)!;
  const allNodes = pic!.walks.flatMap((w) => w.nodes);
  const heading = pic!.anchors.map((id) => nameOf(allNodes.find((n) => n.id === id)!)).join(" · ");
  const go = (node: WalkNode) => {
    // A Brain output is not walked to: it opens under the picture and stays lit.
    if (node.kind === "brain") {
      setOpened(node.brain.id);
      setPicked(node.id);
      return;
    }
    if (node.id === walk.centre || isMade(node)) return;
    setTrail((tr) => [...tr, { at, map, name: heading }]);
    setAt(whereOf(node));
    setMap(null);
    cancelAim();
    setHover(null);
    setPicked(null);
    setKept(null);
    setChosen(node.id);
  };
  const back = () => {
    const last = trail[trail.length - 1];
    if (!last) return;
    setTrail((tr) => tr.slice(0, -1));
    setAt(last.at);
    setMap(last.map);
    cancelAim();
    setHover(null);
    setPicked(null);
    setKept(null);
    setChosen(null);
  };
  // A list row: a Brain output opens as its bubble does; anything else joins the trail, or leaves it.
  const tap = (node: WalkNode) => {
    if (node.kind === "brain") return go(node);
    if (isMade(node)) return;
    setPicks((ps) => (ps.some((p) => p.id === node.id) ? ps.filter((p) => p.id !== node.id) : [...ps, node]));
    setHover(null);
    setPicked(null);
  };
  const unpick = (id: string) => setPicks((ps) => ps.filter((p) => p.id !== id));
  const viewMap = () => {
    setTrail((tr) => [...tr, { at, map, name: heading }]);
    setMap(picks.map(whereOf));
    setAt(null);
    cancelAim();
    setHover(null);
    setPicked(null);
    setKept(null);
    setChosen(null);
  };
  const chosenIds = new Set(picks.map((p) => p.id));
  // What a search found and the picture leaves out: past its limit, or not on the normal shelf.
  const foundCount = !at && !map && anchors[0] && "found" in anchors[0] ? anchors[0].found.length : 0;
  const drawnFound = foundCount ? pic!.walks[0].nodes.filter((n) => n.kind === "note" && n.ring === 1).length : 0;

  const pos = (d: Drawn) => {
    const a = d.mode === "leave" ? 1 - e : d.mode === "enter" ? e : 1;
    return { x: d.x0 + (d.x1 - d.x0) * e, y: d.y0 + (d.y1 - d.y0) * e, a };
  };
  const drawn = [...scene.nodes.values()].filter((d) => d.mode !== "leave" || e < 1);
  const where = new Map(drawn.map((d) => [d.node.id, pos(d)]));
  const dimOf = (id: string, kind: "node" | "edge") => (!lit ? 1 : (kind === "node" ? lit.nodes : lit.edges).has(id) ? 1 : DIM);
  const alone = walk.nodes.length === 1;
  // The bubble chosen, until the walk it asked for has arrived or failed.
  const pending = chosen && walk.centre !== chosen && !res.error ? chosen : null;

  const stripNode = shownOf(walk, kept);
  const ringOf = new Map(walk.nodes.map((n) => [n.id, n.ring]));

  const lists = pic!.walks.map((w) => ({ walk: w, rows: listOf(w), name: nameOf(w.nodes.find((n) => n.id === w.centre)!) }));
  const shares = pic!.shares;
  const words: Record<Share, string> = { shared: t(pic!.anchors.length > 2 ? "walkInAll" : "walkInBoth"), only: t("walkOnlyHere") };
  // A row pointed at lights its bubble as a bubble does, at once; a list has no crowd to cross.
  const point = (id: string) => {
    cancelAim();
    setHover(id);
  };

  const column = { multi, height, struck, lit: lit?.nodes ?? null, chosen: chosenIds, shares, words, onPoint: point, onLeave: () => aim(null, LET_GO_MS), t, lang };

  const picture = (
    <>
      <div
        ref={setStage}
        className="w-full overflow-hidden rounded-2xl border border-border bg-card"
        style={{ height, position: "relative" }}
        onPointerEnter={cancelAim}
        onPointerLeave={() => aim(null, LET_GO_MS)}
      >
        {layout && (
          <svg
            width={layout.width}
            height={layout.height}
            role="img"
            aria-label={t("webTitle")}
            style={{ display: "block" }}
          >
            <rect
              width={layout.width}
              height={layout.height}
              fill="transparent"
              onClick={() => {
                // Empty space: back to the anchors themselves, from any walk taken since.
                if (trail.length) {
                  setTrail([]);
                  setAt(null);
                  setMap(null);
                  setChosen(null);
                  cancelAim();
                  setHover(null);
                }
                setPicked(null);
                setKept(null);
              }}
            />
            <defs>
              <filter id="walk-glow" x="-60%" y="-60%" width="220%" height="220%">
                <feGaussianBlur stdDeviation="6" />
              </filter>
            </defs>

            {layout.clusters.map((c, i) =>
              i % 2 === 0 ? (
                <rect key={c.lo} x={layout.along === "x" ? 0 : c.lo} y={layout.along === "x" ? c.lo : 0} width={layout.along === "x" ? layout.width : c.hi - c.lo} height={layout.along === "x" ? c.hi - c.lo : layout.height} className="fill-muted" fillOpacity={0.45} pointerEvents="none" />
              ) : null,
            )}

            {layout.ticks.map((tick) => (
              <g key={tick.iso}>
                {layout.along === "x" ? (
                  <line x1={tick.at} x2={tick.at} y1={14} y2={layout.height - 30} className="stroke-border" strokeWidth={1} strokeDasharray="2 6" />
                ) : (
                  <line x1={14} x2={layout.width - 14} y1={tick.at} y2={tick.at} className="stroke-border" strokeWidth={1} strokeDasharray="2 6" />
                )}
                <text
                  x={layout.along === "x" ? tick.at : 16}
                  y={layout.along === "x" ? layout.height - 12 : tick.at - 5}
                  textAnchor={layout.along === "x" ? "middle" : "start"}
                  fontSize={11}
                  className="fill-current text-muted-foreground"
                >
                  {tick.kind === "year" ? tick.iso.slice(0, 4) : formatFactDate(tick.iso.slice(0, 7), lang)}
                </text>
              </g>
            ))}

            {layout.breaks.map((b) => (
              <g key={b.from}>
                {layout.along === "x" ? (
                  <>
                    <line x1={b.at} x2={b.at} y1={14} y2={layout.height - 44} className="stroke-border" strokeWidth={1} strokeDasharray="1 4" />
                    <text x={b.at} y={layout.height - 30} textAnchor="middle" fontSize={11} className="fill-current text-muted-foreground">
                      {`${formatFactDate(b.from.slice(0, 7), lang)} ⁄⁄ ${formatFactDate(b.to.slice(0, 7), lang)}`}
                    </text>
                  </>
                ) : (
                  <>
                    <line x1={14} x2={layout.width - 14} y1={b.at} y2={b.at} className="stroke-border" strokeWidth={1} strokeDasharray="1 4" />
                    <text x={16} y={b.at - 5} fontSize={11} className="fill-current text-muted-foreground">
                      {`${formatFactDate(b.from.slice(0, 7), lang)} ⁄⁄ ${formatFactDate(b.to.slice(0, 7), lang)}`}
                    </text>
                  </>
                )}
              </g>
            ))}

            {/* Lines answer nothing: only bubbles and list rows do, so the pointer never loses what it holds on the way. */}
            {drawOrder([...scene.edges.values()], ringOf).map(({ edge, mode, level }) => {
                const a = where.get(edge.a);
                const b = where.get(edge.b);
                if (!a || !b) return null;
                const alpha = (mode === "leave" ? 1 - e : mode === "enter" ? e : 1) * dimOf(edge.id, "edge");
                const d = curve(a.x, a.y, b.x, b.y, edge.kind === "under" ? 0.08 : 0.14);
                const dotted = edge.kind === "subject" || edge.kind === "theme";
                const dashed = edge.kind === "read";
                const heavy = lit?.edges.has(edge.id) ? 1.4 : 1;
                return (
                  <path
                    key={edge.id}
                    d={d}
                    fill="none"
                    opacity={alpha}
                    pointerEvents="none"
                    style={{ stroke: levelColour(level), transition: e >= 1 ? "opacity 260ms ease" : "none" }}
                    strokeWidth={LEVEL_WIDTH[level] * heavy}
                    strokeLinecap="round"
                    strokeDasharray={dotted ? "1 7" : dashed ? "6 5" : undefined}
                  />
                );
              })}

            {drawn
              .sort((x, y) => (x.node.id === walk.centre ? 1 : 0) - (y.node.id === walk.centre ? 1 : 0))
              .map((d) => {
                const p = where.get(d.node.id)!;
                const isCentre = d.node.id === walk.centre;
                const tag = d.node.kind === "tag";
                const colour = levelColour(levelOfRing(d.node.ring));
                const crossed = isStruck(d.node, struck);
                const alpha = p.a * dimOf(d.node.id, "node") * (d.node.ring >= 3 ? 0.75 : 1) * (crossed ? 0.6 : 1);
                const open = (ev: React.MouseEvent) => {
                  ev.stopPropagation();
                  if (touch.current && picked !== d.node.id) setPicked(d.node.id);
                  else go(d.node);
                };
                return (
                  <g
                    key={d.node.id}
                    transform={`translate(${p.x} ${p.y})`}
                    opacity={alpha}
                    style={{ cursor: "pointer", outline: "none", transition: e >= 1 ? "opacity 260ms ease" : "none" }}
                    role="button"
                    tabIndex={0}
                    aria-label={nameOf(d.node)}
                    onPointerEnter={(ev) => {
                      if (ev.pointerType !== "touch") aim(d.node.id, REST_MS, serverMode && d.node.kind !== "brain" ? whereOf(d.node) : undefined);
                    }}
                    onPointerLeave={cancelAim}
                    onPointerDown={(ev) => {
                      touch.current = ev.pointerType === "touch";
                    }}
                    onClick={open}
                    onKeyDown={(ev) => ev.key === "Enter" && go(d.node)}
                  >
                    <circle r={Math.max(d.r + 6, 18)} fill="transparent" />
                    <circle r={d.r + (isCentre ? 12 : 7)} style={{ fill: colour }} fillOpacity={0.3} filter="url(#walk-glow)" />
                    {pending === d.node.id && (
                      <circle r={d.r + 10} fill="none" style={{ stroke: colour }} strokeWidth={2}>
                        {!wantsStill() && <animate attributeName="opacity" values="0.9;0.25;0.9" dur="0.9s" repeatCount="indefinite" />}
                      </circle>
                    )}
                    {isCentre && scene.moved && e < 1 && <circle r={d.r + 8 + 46 * e} fill="none" style={{ stroke: colour }} strokeWidth={2} opacity={0.7 * (1 - e)} />}
                    {quoted.has(d.node.id) ? (
                      <path d={diamond(d.r + 3)} className="stroke-card" style={{ fill: colour }} strokeWidth={1.6} strokeLinejoin="round" />
                    ) : (
                      <circle
                        r={d.r}
                        className={tag ? undefined : "stroke-card"}
                        style={tag ? { fill: colour, stroke: colour } : { fill: colour }}
                        fillOpacity={tag ? 0.15 : undefined}
                        strokeWidth={isCentre ? 3 : 1.6}
                      />
                    )}
                    {shares.get(d.node.id) && (
                      <g transform={`translate(${markAt(d.r, d.named).dx} ${markAt(d.r, d.named).dy})`} className="text-muted-foreground">
                        <ShareGlyph share={shares.get(d.node.id)!} />
                      </g>
                    )}
                    {tag && d.node.kind === "tag" && (
                      <text textAnchor="middle" dy="0.35em" fontSize={Math.max(11, Math.min(15, d.r * 0.7))} fontWeight={600} className="fill-current" textDecoration={crossed ? "line-through" : undefined}>
                        {d.node.count}
                      </text>
                    )}
                    {d.named && (
                      <text
                        x={d.named === "right" ? d.r + 6 : d.named === "left" ? -(d.r + 6) : 0}
                        y={d.named === "below" ? d.r + 15 : d.named === "above" ? -(d.r + 6) : 4}
                        textAnchor={d.named === "right" ? "start" : d.named === "left" ? "end" : "middle"}
                        fontSize={12}
                        fontWeight={tag || isCentre ? 600 : 400}
                        className="fill-current stroke-card"
                        strokeWidth={4}
                        paintOrder="stroke"
                        strokeLinejoin="round"
                        textDecoration={crossed ? "line-through" : undefined}
                      >
                        {d.label}
                      </text>
                    )}
                  </g>
                );
              })}
          </svg>
        )}

        {alone && <p className="text-center text-sm text-muted-foreground" style={{ position: "absolute", bottom: 40, left: 16, right: 16 }}>{t("walkAlone")}</p>}
      </div>

      <div style={{ height: STRIP_H }} className="mt-2" aria-live="polite" onPointerEnter={cancelAim} onPointerLeave={() => aim(null, LET_GO_MS)}>
        {stripNode && (
          <div className="overflow-y-auto rounded-2xl border border-border bg-card p-3 text-sm" style={{ maxHeight: STRIP_H }}>
            {stripNode.kind === "note" ? (
              <NoteCard node={stripNode} summary={summaryOf(stripNode)} share={shares.get(stripNode.id)} words={words} lang={lang} t={t} />
            ) : stripNode.kind === "brain" ? (
              <BrainCard node={stripNode} open={opened === stripNode.brain.id} onOpen={() => go(stripNode)} lang={lang} t={t} />
            ) : (
              <TagCard node={stripNode} crossed={isStruck(stripNode, struck)} t={t} />
            )}
            <Connections node={stripNode} walk={walk} t={t} />
          </div>
        )}
      </div>

      <div className="mt-2 flex flex-wrap gap-3 text-xs text-muted-foreground">
        {[
          { text: t("walkKeyHere"), colour: levelColour(1), width: LEVEL_WIDTH[1], dash: undefined },
          { text: t("walkKeyNear"), colour: levelColour(2), width: LEVEL_WIDTH[2], dash: undefined },
          { text: t("walkKeyFar"), colour: levelColour(3), width: LEVEL_WIDTH[3], dash: undefined },
          { text: t("walkKeyShared"), colour: null, width: 2.4, dash: "1 6" },
        ].map((k) => (
          <span key={k.text} className="inline-flex items-center gap-1">
            <svg width="24" height="8" aria-hidden="true">
              <line x1="2" y1="4" x2="22" y2="4" className={k.colour ? undefined : "stroke-muted-foreground"} style={k.colour ? { stroke: k.colour } : undefined} strokeWidth={k.width} strokeLinecap="round" strokeDasharray={k.dash} />
            </svg>
            {k.text}
          </span>
        ))}
        {view !== "off" && (
          <span className="inline-flex items-center gap-1">
            <svg width="14" height="14" viewBox="-7 -7 14 14" aria-hidden="true" className="text-muted-foreground">
              <circle r={5} fill="currentColor" />
            </svg>
            <svg width="24" height="8" aria-hidden="true">
              <line x1="2" y1="4" x2="22" y2="4" className="stroke-muted-foreground" strokeWidth={2.4} strokeLinecap="round" strokeDasharray="6 5" />
            </svg>
            {t("walkKeyBrain")}
          </span>
        )}
        {view === "with" && (
          <span className="inline-flex items-center gap-1">
            <svg width="14" height="14" viewBox="-7 -7 14 14" aria-hidden="true" className="text-muted-foreground">
              <path d={diamond(5)} fill="currentColor" />
            </svg>
            {t("walkKeyQuoted")}
          </span>
        )}
        {multi &&
          (["shared", "only"] as Share[]).map((share) => (
            <span key={share} className="inline-flex items-center gap-1">
              <svg width="14" height="8" viewBox="-7 -4 14 8" aria-hidden="true" className="text-muted-foreground">
                <ShareGlyph share={share} />
              </svg>
              {words[share]}
            </span>
          ))}
      </div>

      <Reveal open={opened !== null}>
        {reading && (
          <section className="mt-4 rounded-2xl border border-border bg-card p-3">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <Button size="sm" variant="secondary" tip={t("tipWalkBrainClose")} onClick={() => setOpened(null)}>
                {t("walkBrainClose")}
              </Button>
            </div>
            <ReadingById key={reading} id={reading} />
          </section>
        )}
      </Reveal>
    </>
  );

  // Whether Brain outputs are drawn, and of which function.
  const brainBar = (
    <div className="mb-2 flex flex-wrap gap-2">
      {BRAIN_VIEWS.map((v) => (
        <Button key={v} size="sm" variant={view === v ? "primary" : "secondary"} tip={t(VIEW_LABEL[v].tip)} aria-pressed={view === v} onClick={() => setView(v)}>
          {t(VIEW_LABEL[v].label)}
        </Button>
      ))}
      {view !== "off" &&
        [null, ...JOBS_SHOWN].map((k) => (
          <Button key={k ?? "any"} size="sm" variant={job === k ? "primary" : "secondary"} tip={t("tipWalkBrainJob")} aria-pressed={job === k} onClick={() => setJob(k)}>
            {k ? t(JOB_LABEL[k]) : t("walkBrainAny")}
          </Button>
        ))}
    </div>
  );

  return (
    <div ref={setOuter}>
      {picks.length > 0 && (
        <div className="mb-2 flex flex-wrap items-center gap-2">
          {picks.map((p, i) => (
            <span key={p.id} className="inline-flex items-center gap-2">
              {i > 0 && <span aria-hidden className="text-muted-foreground">›</span>}
              <Pill onRemove={() => unpick(p.id)} removeLabel={t("brainRemove")} tip={t("tipWalkTrailItem")} removeTip={t("tipWalkTrailRemove")}>
                {nameOf(p)}
              </Pill>
            </span>
          ))}
          <Button size="sm" variant="secondary" tip={t("tipWalkTrailMap")} onClick={viewMap}>
            {t("walkTrailMap")}
          </Button>
          <TrailFill fill={price?.fill} t={t} />
          <AddToButton things={picks.flatMap((p) => (p.kind === "note" ? [{ ref: `note:${p.id}` }] : p.kind === "tag" ? [{ ref: `tag:${nameOf(p).replace(/^#/, "")}` }] : []))} />
          <Button size="sm" variant="primary" tip={t("tipWalkTrailUse")} onClick={() => pick && router.push(thinkHref({ pick, alone: true }))}>
            {t("walkTrailUse")}
            <Cost credits={price?.credits} why={price?.credits != null ? t("costReading", { n: price.credits, notes: price.notes ?? 0, balance: price.balance ?? 0 }) : undefined} />
          </Button>
        </div>
      )}
      <div className="mb-3 flex flex-wrap items-center gap-3">
        {trail.length > 0 && (
          <Button size="sm" variant="secondary" tip={trail[trail.length - 1].name} onClick={back}>
            {t("walkBack", { name: trail[trail.length - 1].name })}
          </Button>
        )}
        <h2 className="text-2xl font-bold">{multi ? heading : nameOf(centre)}</h2>
        {!multi && (
          <span className="text-sm text-muted-foreground">
            {centre.kind === "tag" ? t("webNotes", { n: centre.count }) : formatDateShort(centre.at, lang)}
          </span>
        )}
        {centre.kind === "note" && (
          <NoteLink note={centre.note} className="ml-auto text-sm font-medium hover:underline">
            {t("walkOpen")}
          </NoteLink>
        )}
        {!multi && centre.kind === "tag" && centre.meaning && <p className="w-full text-sm text-muted-foreground">{centre.meaning}</p>}
        {centre.kind === "note" && summaryOf(centre) && (
          <NoteLink note={centre.note} className="w-full text-sm text-muted-foreground">
            {summaryOf(centre)}
          </NoteLink>
        )}
      </div>
      {brainBar}
      {foundCount > drawnFound && <p className="mb-2 text-sm text-muted-foreground">{t("mapShows", { shown: drawnFound, n: foundCount })}</p>}
      {view !== "off" && !walk.nodes.some((n) => n.kind === "brain") && <p className="mb-2 text-sm text-muted-foreground">{t("walkBrainNone")}</p>}

      {beside ? (
        <div style={{ display: "grid", gridTemplateColumns: `minmax(0, 1fr) ${SIDE_W}px`, gap: SIDE_GAP, alignItems: "start" }}>
          <div style={{ minWidth: 0 }}>{picture}</div>
          {/* The lists one above the other, sharing the picture's height, so the picture keeps the width. */}
          <div style={{ display: "flex", flexDirection: "column", gap: 12, minWidth: 0 }}>
            {lists.map((l) => (
              <ListColumn key={l.walk.centre} list={l} onTap={tap} {...column} height={Math.max(120, Math.floor((height - (lists.length - 1) * 12 - (multi ? lists.length * 26 : 0)) / lists.length))} />
            ))}
          </div>
        </div>
      ) : (
        <div>
          <div className="mb-2 flex gap-2">
            <Button size="sm" variant={page === 0 ? "primary" : "secondary"} tip={t("tipWalkPicture")} aria-pressed={page === 0} onClick={() => showPage(0)}>
              {t("walkPicture")}
            </Button>
            {lists.map((l, i) => (
              <Button key={l.walk.centre} size="sm" variant={page === i + 1 ? "primary" : "secondary"} tip={t("tipWalkList")} aria-pressed={page === i + 1} onClick={() => showPage(i + 1)}>
                {multi ? l.name : t("walkList")}
              </Button>
            ))}
          </div>
          <div
            ref={pager}
            onScroll={(ev) => setPage(Math.round(ev.currentTarget.scrollLeft / Math.max(1, ev.currentTarget.clientWidth)))}
            style={{ display: "flex", overflowX: "auto", scrollSnapType: "x mandatory", scrollbarWidth: "none", overscrollBehaviorX: "contain" }}
          >
            <div style={{ flex: "0 0 100%", minWidth: 0, scrollSnapAlign: "start" }}>{picture}</div>
            {lists.map((l) => (
              <div key={l.walk.centre} style={{ flex: "0 0 100%", minWidth: 0, scrollSnapAlign: "start" }}>
                <ListColumn list={l} onTap={tap} {...column} />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** One anchor's list, titled with the anchor when the picture holds several. */
function ListColumn({ list, multi, height, struck, lit, chosen, shares, words, onPoint, onLeave, onTap, t, lang }: { list: { walk: Walk; rows: Row[]; name: string }; multi: boolean; height: number; struck: ReadonlySet<string>; lit: Set<string> | null; chosen: ReadonlySet<string>; shares: ReadonlyMap<string, Share>; words: Record<Share, string>; onPoint: (id: string) => void; onLeave: () => void; onTap: (n: WalkNode) => void; t: T; lang: Lang }) {
  return (
    <div style={{ minWidth: 0 }}>
      {multi && (
        <p className="mb-1 text-sm font-semibold" style={{ color: levelColour(1) }}>
          {list.name}
        </p>
      )}
      <WalkList rows={list.rows} height={height} struck={struck} lit={lit} centre={list.walk.centre} chosen={chosen} shares={shares} words={words} onPoint={onPoint} onLeave={onLeave} onTap={onTap} t={t} lang={lang} />
    </div>
  );
}

const FILL_LABEL = { under: "walkFillUnder", near: "walkFillNear", over: "walkFillOver" } as const;
const FILL_DOT = { under: "bg-success", near: "bg-warning", over: "bg-destructive" } as const;

/** How full the Brain's aim is with the trail: all read, near the limit, or over it (passages chosen). Its slot is held while it is priced. */
function TrailFill({ fill, t }: { fill: number | undefined; t: T }) {
  const state = fill == null ? null : fill <= NEAR ? "under" : fill <= 1 ? "near" : "over";
  const shown = state ?? "under";
  const dot = FILL_DOT[shown];
  return (
    <span data-tip={t("tipWalkTrailFill")} className={`inline-flex items-center gap-1 text-xs text-muted-foreground ${state ? "" : "invisible"}`}>
      <span aria-hidden className={dot} style={{ display: "inline-block", width: 8, height: 8, borderRadius: "50%" }} />
      {t(FILL_LABEL[shown])}
    </span>
  );
}

function NoteCard({ node, summary, share, words, lang, t }: { node: Extract<WalkNode, { kind: "note" }>; summary: string | null; share: Share | undefined; words: Record<Share, string>; lang: Lang; t: T }) {
  return (
    <div>
      <p className="font-medium">{node.note.title}</p>
      {share && (
        <p className="mb-1">
          <ShareMark share={share} word={words[share]} />
        </p>
      )}
      <p className="mb-1 text-xs text-muted-foreground">
        {formatDateShort(node.at, lang)}
        {node.tags.length > 0 && ` · ${node.tags.map((tag) => `#${tag}`).join(" ")}`}
      </p>
      {summary && (
        <NoteLink note={node.note} className="mb-2 block text-muted-foreground">
          {summary}
        </NoteLink>
      )}
      <NoteLink note={node.note} className="mt-2 block rounded-2xl border border-border p-3 text-center font-medium hover:underline">
        {t("walkOpen")}
      </NoteLink>
    </div>
  );
}

function BrainCard({ node, open, onOpen, lang, t }: { node: Extract<WalkNode, { kind: "brain" }>; open: boolean; onOpen: () => void; lang: Lang; t: T }) {
  return (
    <div>
      <p className="font-medium">{node.brain.title || t(JOB_LABEL[node.brain.job])}</p>
      <p className="mb-1 text-xs text-muted-foreground">
        {t(JOB_LABEL[node.brain.job])} · {formatDateShort(node.at, lang)} · {t("walkBrainRead", { n: node.read })}
      </p>
      {!open && (
        <Button size="sm" variant="secondary" className="mt-2" tip={t("tipWalkBrainOpen")} onClick={onOpen}>
          {t("walkBrainOpen")}
        </Button>
      )}
    </div>
  );
}

function TagCard({ node, crossed, t }: { node: Extract<WalkNode, { kind: "tag" }>; crossed: boolean; t: T }) {
  return (
    <div>
      <p className="font-medium">
        <span style={{ textDecoration: crossed ? "line-through" : undefined }}>#{node.name}</span> <span className="text-muted-foreground" style={{ fontWeight: 400 }}>· {t("webNotes", { n: node.count })}</span>
      </p>
      {node.meaning && <p className="text-muted-foreground">{node.meaning}</p>}
    </div>
  );
}

/** Everything the lit bubble touches in this picture, and why, one line each. */
function Connections({ node, walk, t }: { node: WalkNode; walk: Walk; t: T }) {
  const own = connectionsOf(walk, node.id);
  if (!own.length) return null;
  return (
    <div className="mt-2 border-border" style={{ borderTop: "1px solid", paddingTop: 8 }}>
      <p className="mb-1 text-xs font-medium text-muted-foreground">{t("walkConnected")}</p>
      {own.map((edge) => (
        <div key={edge.id} className="mb-1">
          <EdgeCard edge={edge} walk={walk} t={t} />
        </div>
      ))}
    </div>
  );
}

const noteNamed = (note: { id: string; title: string; path?: string | null }) => (
  <NoteLink note={note} className="font-medium hover:underline">
    {note.title}
  </NoteLink>
);

/** Why one line is there, in words about the notes. */
function EdgeCard({ edge, walk, t }: { edge: WalkEdge; walk: Walk; t: T }) {
  const node = (id: string) => walk.nodes.find((n) => n.id === id);
  const a = node(edge.a);
  const b = node(edge.b);
  if (!a || !b) return null;
  if (edge.kind === "read" && a.kind === "brain") return <p>{t(b.kind === "tag" ? "webBrainReadTag" : "webBrainReadNote", { output: nameOf(a), name: nameOf(b) })}</p>;
  if (a.kind !== "note" || b.kind !== "note") return null;
  if (edge.kind === "link") {
    return (
      <p>
        {noteNamed(a.note)} {t(PHRASE[edge.type ?? "revisits"].to)} {noteNamed(b.note)}
        {edge.why && <span className="block text-muted-foreground">{edge.why}</span>}
      </p>
    );
  }
  return (
    <p>
      {noteNamed(a.note)} · {noteNamed(b.note)}
      <span className="block text-muted-foreground">{edge.kind === "subject" ? t("webSubject", { subject: edge.name ?? "" }) : t("webTheme", { theme: edge.name ?? "" })}</span>
    </p>
  );
}

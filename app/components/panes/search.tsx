"use client";

// [Librarian, Guru]
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useLang } from "@/hooks/use-lang";
import { factMeta } from "@/lib/note/fact-line";
import { useCounts } from "@/hooks/use-notes-page";
import { tagsByUse } from "@/lib/note/notes-page";
import { ShowMore } from "@/components/note-pages";
import { type SearchResult, useSearch } from "@/hooks/use-search";
import { useApi } from "@/lib/api";
import type { FactHit } from "@/lib/note/fact-line";
import { noteName, normalizeTags } from "@/lib/note/filing";
import { NoteRow } from "@/components/note-row";
import { BrainHits } from "@/components/what-next";
import { NoteShortcuts } from "@/components/note-shortcuts";
import { SwitchesNotice } from "@/components/switches-notice";
import { KindPicker } from "@/components/kind-picker";
import { readKinds } from "@/lib/note/kinds";
import { AddToButton } from "@/components/add-to";
import { ITEMS } from "@/lib/writing/essay-shape";
import { WebView } from "@/components/web-view";
import { formatFactDate } from "@/lib/format";
import { moveTo } from "@/lib/note/in-place";
import { thinkHref } from "@/lib/note/think";
import { type WebSet, readWebSet, rememberWebSet, rememberedWebSet, webSetHref, webSetQuery } from "@/lib/note/web-set";
import { Button, Chip, Heading, Input, List, Notice, Pill, Reveal, buttonClass, selectClass } from "@/components/ui";

/** How far back a search looks. Days, or everything. */
const RANGES = { any: 0, week: 7, month: 30, year: 365 } as const;
type Range = keyof typeof RANGES;

function since(range: Range): string | null {
  if (range === "any") return null;
  const from = new Date();
  from.setDate(from.getDate() - RANGES[range]);
  from.setHours(0, 0, 0, 0);
  return from.toISOString();
}

/**
 * Finding a note: one box for words, meaning, a #tag and a loose date, and the
 * map of the same results. Typing is free: words matched against the store,
 * and the facts already read out of it. The meaning is asked for by itself
 * once the words have settled (`useSearch()`). What was read as a tag or a
 * date shows as a chip that can go, or be words again. Ask opens Think on the
 * question typed and these filters, where the answer is priced and written.
 *
 * The map is here and nowhere else: `?view=map`, opened on a set of tags
 * (`set`, `off`), a note (`note`) or anything Mnemo found (`on`), each a pill
 * that narrows the list the same way.
 */
export function SearchPane() {
  const { t, lang } = useLang();
  const params = useSearchParams();
  // An address can carry a search — a shared or bookmarked link, or Enter in
  // the sidebar — and a tag view's "Search these notes" narrows it by `tags`.
  const asked = params.get("q") || "";
  const within = normalizeTags((params.get("tags") || "").split(","));
  const withinKinds = readKinds(params.get("kinds"));
  const { query, setQuery, read, drop, asWords, setFilters, within: narrowed, results, active, meaning, meaningDue, more, showMore, brain } = useSearch();
  const counts = useCounts().data;

  const map = params.get("view") === "map";
  const rawSet = params.get("set");
  const rawOff = params.get("off");
  const set = useMemo(() => readWebSet(rawSet, rawOff), [rawSet, rawOff]);
  const note = params.get("note");
  const on = params.get("on");
  const anchored = Boolean(on || note || set.live.length);
  const around = useApi<{ title: string; notes: string[] }>(on ? `/api/notes/ref?on=${encodeURIComponent(on)}` : null);
  const centre = useApi<{ recordings: { id: string; path: string; label: string }[] }>(note ? `/api/recordings?ids=${note}` : null);

  const [showFilters, setShowFilters] = useState(within.length > 0 || withinKinds.length > 0);
  const [tagFilters, setTagFilters] = useState<string[]>(within);
  const [kindFilters, setKindFilters] = useState(withinKinds);
  const [range, setRange] = useState<Range>("any");
  const [language, setLanguage] = useState("");
  const [actionsOnly, setActionsOnly] = useState(false);
  // Cold storage and Trash are searched only here, by words, never by the AI.
  const [where, setWhere] = useState<"" | "cold" | "trash">("");
  // What the store already knows about the words being typed. The one
  // request a keystroke may make: rows read when each note completed, so no
  // model, no embedding and nothing billed.
  const from = since(range);

  useEffect(() => {
    if (asked) setQuery(asked);
    // The address seeds the search once; after that the box owns it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked]);

  useEffect(() => {
    setFilters({
      tags: tagFilters,
      kinds: kindFilters,
      from,
      language,
      actionsOnly,
      ...(where ? { shelf: where } : {}),
      ...(on ? { on } : note ? { note } : set.live.length ? { any: set.live } : {}),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tagFilters.join(","), kindFilters.join(","), from, language, actionsOnly, where, on, note, set]);

  const trimmed = read.words;
  // Asked for once typing pauses, not on every key.
  const [settled, setSettled] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setSettled(trimmed), 350);
    return () => clearTimeout(timer);
  }, [trimmed]);
  const facts =
    useApi<{ facts: FactHit[] }>(settled.length >= 3 ? `/api/notes/facts?q=${encodeURIComponent(settled)}` : null, {
      keepPreviousData: true,
    }).data?.facts ?? [];
  const shownFacts = trimmed.length >= 3 && !where ? facts : [];

  // The tags on offer are the ones the store actually uses, most used first.
  const tags = tagsByUse(counts?.sets ?? []);

  const pinned = (counts?.pinned ?? []).map((n) => ({ id: n.id, path: n.path, label: noteName(n.path, n.label) }));

  // The question goes to Think as it was typed, with the filters it was typed under.
  const question = query.replace(/#/g, "").replace(/\s+/g, " ").trim();
  const askHref = thinkHref({
    ask: { q: question, tags: narrowed.tags ?? [], kinds: kindFilters, from: narrowed.from ?? null, to: narrowed.to ?? null, language: language || null, actions: actionsOnly },
  });

  // Words, chips or filters, rather than only what the map was opened on.
  const looking = trimmed.length >= 2 || read.tags.length > 0 || read.date !== null || tagFilters.length > 0 || kindFilters.length > 0 || from !== null || language !== "" || actionsOnly;
  // The last set on this device is remembered at every change and put back when the map opens on a bare
  // address; an emptied set is `set=`, which is an address that has decided. Drawn only once the device is known.
  const onDevice = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );
  const bare = map && !params.has("set") && !params.has("off") && !note && !on && !looking;
  const setQueryNow = webSetQuery(set);
  const [kept] = useState(() => (typeof window === "undefined" ? "" : rememberedWebSet()));
  const restoring = onDevice && bare && !!kept;
  const chose = params.has("set") || params.has("off");
  useEffect(() => {
    if (!onDevice || !map) return;
    if (restoring) moveTo(`/search?view=map&${kept}`, true);
    else if (chose) rememberWebSet(setQueryNow);
  }, [onDevice, map, restoring, kept, chose, setQueryNow]);

  /** The other view of the same results: the address keeps everything else. */
  function show(view: "list" | "map") {
    const next = new URLSearchParams(params.toString());
    next.delete("view");
    if (view === "map") next.set("view", "map");
    // The words are in the box; an old `q` in the address must not come back over them.
    next.delete("q");
    moveTo(`/search${next.size ? `?${next}` : ""}`);
  }
  /** What the map was opened on, let go. */
  const letGo = () => moveTo(map ? webSetHref({ live: [], struck: [] }) : "/search");
  const setTo = (next: WebSet) => moveTo(map ? webSetHref(next) : `/search?${webSetQuery(next)}`);

  // What the map draws: what was found, words and meaning alike, held until the meaning is in, so the
  // picture changes once; else the thing it was opened on; else every note.
  const title = [trimmed, ...read.tags.map((x) => `#${x.tag}`), ...tagFilters.map((x) => `#${x}`), read.date?.raw].filter(Boolean).join(" · ");
  const ids = looking && results && !meaningDue ? [...results, ...meaning].map((r) => r.note.id).join(",") : null;
  const [drawn, setDrawn] = useState<{ ids: string; title: string } | null>(null);
  if (ids !== null && (drawn?.ids !== ids || drawn.title !== title)) setDrawn({ ids, title });
  const found = looking ? drawn && { ids: drawn.ids.split(",").filter(Boolean), title: drawn.title || t("mapFound") } : on && around.data ? { ids: around.data.notes, title: around.data.title } : null;

  const pills = (
    <>
      {read.tags.map((x) => (
        <Pill key={x.raw} onClick={() => asWords(x.raw)} onRemove={() => drop(x.raw)} removeLabel={t("brainRemove")} tip={t("tipChipWords")} removeTip={t("tipChipDrop")}>
          #{x.tag}
        </Pill>
      ))}
      {read.date && (
        <Pill onClick={() => asWords(read.date!.raw)} onRemove={() => drop(read.date!.raw)} removeLabel={t("brainRemove")} tip={t("tipChipWords")} removeTip={t("tipChipDrop")}>
          {read.date.raw}: {[read.date.from && formatFactDate(read.date.from, lang), read.date.to && formatFactDate(read.date.to, lang)].map((x) => x ?? "…").join(" – ")}
        </Pill>
      )}
      {on && around.data && (
        <Pill onRemove={letGo} removeLabel={t("brainRemove")} tip={t("tipMapOn")} removeTip={t("tipMapOnDrop")}>
          {t("mapOn", { name: around.data.title })}
        </Pill>
      )}
      {note && centre.data?.recordings[0] && (
        <Pill onRemove={letGo} removeLabel={t("brainRemove")} tip={t("tipMapOn")} removeTip={t("tipMapOnDrop")}>
          {t("mapOn", { name: noteName(centre.data.recordings[0].path, centre.data.recordings[0].label) })}
        </Pill>
      )}
      {!on &&
        !note &&
        [...set.live, ...set.struck].map((tag) => (
          <Pill key={tag} onRemove={() => setTo({ live: set.live.filter((x) => x !== tag), struck: set.struck.filter((x) => x !== tag) })} removeLabel={t("brainRemove")} tip={t("tipMapOn")} removeTip={t("tipMapOnDrop")}>
            {set.struck.includes(tag) ? <s>#{tag}</s> : `#${tag}`}
          </Pill>
        ))}
    </>
  );

  const row = (result: SearchResult) => (
    <NoteRow
      key={result.note.id}
      note={{ ...result.note, shelf: where || result.note.shelf }}
      meta={result.note.in_fiction && <span data-tip={t("tipInFiction")}>{t("inFiction")}</span>}
      excerpt={result.excerpt}
    />
  );
  const list = (
    <>
      {shownFacts.length > 0 && (
        <Notice className="mb-4">
          <Heading>{t("knownAlready")}</Heading>
          <ul className="space-y-1 text-sm">
            {shownFacts.map((fact) => (
              <li key={fact.id}>
                <Link href={`/transcript/${fact.recordingId}`} className="hover:underline">
                  <span className="font-medium">{fact.subject}</span>
                  <span className="text-muted-foreground">
                    {": "}
                    {factMeta(fact, lang)}
                  </span>
                  {fact.valueText}
                </Link>
              </li>
            ))}
          </ul>
        </Notice>
      )}

      {!active ? (
        // Before a word is typed, the two shortest routes back to a note.
        <div>
          <p className="mb-4 text-sm text-muted-foreground">{t("searchEmpty")}</p>
          <NoteShortcuts pinned={pinned} hidden={counts?.hiddenIds} />
        </div>
      ) : (
        <>
          {results === null ? null : results.length === 0 && !meaningDue && meaning.length === 0 ? (
            <div className="py-8 text-center text-muted-foreground">{t("searchNoResults")}</div>
          ) : (
            <>
              {results.length > 0 && <List>{results.map(row)}</List>}
              {more && <ShowMore onMore={showMore} />}
            </>
          )}
          {!where && brain.length > 0 && <BrainHits rows={brain} />}
          {!where && question.length >= 3 && (
            <div className="mt-4 flex flex-wrap gap-2">
              <Link href={askHref} data-tip={t("tipSearchAsk")} className={buttonClass("secondary")}>
                {t("askNotes")}
              </Link>
            </div>
          )}
          {/* Last, so what the meaning adds never moves what is already on screen. */}
          {meaning.length > 0 && (
            <section className="mt-6">
              <Heading className="mb-2">{t("fuzzyDone")}</Heading>
              <List>{meaning.map(row)}</List>
            </section>
          )}
        </>
      )}
    </>
  );

  return (
    <div className={`mx-auto p-4 md:p-6 ${map ? "max-w-[1600px]" : "max-w-2xl"}`}>
      {/* On a wide screen the sidebar's box is this box; one is enough. */}
      <div className="mb-3 flex gap-2 md:hidden">
        <Input type="search" data-tip={t("tipSearchBox")} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("searchPlaceholder")} />
      </div>

      <SwitchesNotice kind="hidden" />
      <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
        <Button size="sm" variant={map ? "secondary" : "primary"} aria-pressed={!map} tip={t("tipSearchList")} onClick={() => show("list")}>
          {t("walkList")}
        </Button>
        <Button size="sm" variant={map ? "primary" : "secondary"} aria-pressed={map} tip={t("tipSearchMap")} onClick={() => show("map")}>
          {t("webTitle")}
        </Button>
        <Chip on={showFilters} aria-expanded={showFilters} tip={t("tipSearchFilter")} onClick={() => setShowFilters(!showFilters)}>
          {t("filter")}
        </Chip>
        {pills}
        {(looking || anchored) && !where && results && results.length > 0 && (
          <AddToButton
            things={[...results, ...meaning].slice(0, ITEMS.atOnce).map((r) => ({ ref: `note:${r.note.id}` }))}
            label={t("addFound", { n: Math.min(ITEMS.atOnce, results.length + meaning.length) })}
          />
        )}
      </div>
      <Reveal open={showFilters}>
        <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
          <select data-tip={t("tipSearchRange")} value={range} onChange={(e) => setRange(e.target.value as Range)} className={selectClass}>
            <option value="any">{t("filterAnyTime")}</option>
            <option value="week">{t("filterWeek")}</option>
            <option value="month">{t("filterMonth")}</option>
            <option value="year">{t("filterYear")}</option>
          </select>
          <select data-tip={t("tipSearchLanguage")} value={language} onChange={(e) => setLanguage(e.target.value)} className={selectClass}>
            <option value="">{t("filterAnyLang")}</option>
            <option value="en">{t("filterEnglish")}</option>
            <option value="cs">{t("filterCzech")}</option>
          </select>
          <Chip on={actionsOnly} tip={t("tipSearchActions")} onClick={() => setActionsOnly(!actionsOnly)}>
            {t("filterActions")}
          </Chip>
          <select data-tip={t("tipSearchShelf")} value={where} onChange={(e) => setWhere(e.target.value as typeof where)} className={selectClass}>
            <option value="">{t("shelfNormal")}</option>
            <option value="cold">{t("shelfCold")}</option>
            <option value="trash">{t("shelfTrash")}</option>
          </select>
        </div>
        <KindPicker chosen={kindFilters} onChange={setKindFilters} />
        {tags.length > 0 && (
          <div className="mb-4 flex flex-wrap gap-1">
            {tags.map((tag) => (
              <Chip
                key={tag}
                on={tagFilters.includes(tag)}
                tip={t("tipSearchTag")}
                onClick={() =>
                  setTagFilters((prev) => (prev.includes(tag) ? prev.filter((x) => x !== tag) : [...prev, tag]))
                }
              >
                #{tag}
              </Chip>
            ))}
          </div>
        )}
      </Reveal>

      {on && around.error ? <Notice className="mb-4">{t("mapGone")}</Notice> : null}
      {map ? (
        looking && found && found.ids.length === 0 ? (
          <div className="py-8 text-center text-muted-foreground">{t("searchNoResults")}</div>
        ) : onDevice && !restoring && (looking || on ? found : true) ? (
          <WebView set={set} note={looking ? null : note} found={found} />
        ) : null
      ) : (
        list
      )}
    </div>
  );
}

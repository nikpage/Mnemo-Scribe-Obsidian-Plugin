"use client";

// [Writer, Librarian]
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSWRConfig } from "swr";
import { useLang } from "@/hooks/use-lang";
import { ApiError, allAnswered, send, useApi } from "@/lib/api";
import { refMapHref } from "@/lib/note/web-set";
import { setCurrentEssay, useCurrentEssay } from "@/lib/writing/current-essay";
import { ESSAY, ITEMS } from "@/lib/writing/essay-shape";
import { type EssayRow, PIECES, essayName } from "@/components/essay-rows";
import { Button, Menu, type MenuItem, Sheet, buttonClass } from "@/components/ui";

/**
 * The two things that can be done with anything Mnemo holds, wherever it is
 * shown: seen on Search's map, and put in an essay. One way for each, drawn
 * as a menu in a list (`ThingMenu`) and as buttons on a page (`ThingActions`).
 */

/** A thing by its address (`lib/note/ref.ts`), or a passage of it. */
export type Thing = { ref: string; quote?: string };
export const ITEMS_URL = "/api/writing/items";
export const itemsUrl = (id: string) => `${ITEMS_URL}?id=${encodeURIComponent(id)}`;

/** The new essay page: ideas out of everything, or out of one thing or words of the person's own. */
export function essayHref({ from, about }: { from?: string; about?: string } = {}): string {
  const query = [from && `from=${encodeURIComponent(from)}`, about?.trim() && `about=${encodeURIComponent(about.trim().slice(0, 1500))}`].filter(Boolean);
  return `/develop/new${query.length ? `?${query.join("&")}` : ""}`;
}

/** Which essay: the one last worked on first, then the others, then a new one. Says where it went, and opens it on asking. */
export function AddTo({ things, onClosed }: { things: Thing[]; onClosed: () => void }) {
  const { t } = useLang();
  const { mutate } = useSWRConfig();
  const pieces = useApi<{ pieces: EssayRow[] }>(PIECES);
  const current = useCurrentEssay();
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState<{ id: string; name: string } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const open = (pieces.data?.pieces ?? [])
    .filter((p) => p.form_key === ESSAY && !p.spoken_id && !p.final_at)
    .sort((a, b) => Number(b.id === current) - Number(a.id === current) || b.touched.localeCompare(a.touched));

  async function add(essay: EssayRow | null) {
    setBusy(true);
    setFailed(null);
    try {
      const { pieceId } = await send<{ pieceId: string }>(ITEMS_URL, "POST", { ...(essay ? { pieceId: essay.id } : {}), items: things.slice(0, ITEMS.atOnce) });
      setCurrentEssay(pieceId);
      setAdded({ id: pieceId, name: essay ? essayName(t, essay) : t("essayNew") });
      void mutate((key) => typeof key === "string" && (key === PIECES || key.startsWith(ITEMS_URL)));
    } catch (err) {
      setFailed(t(err instanceof ApiError && err.status === 404 ? "addToGone" : "saveFailed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet onClosed={onClosed} title={t("addTo")}>
      {(close) => (
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 text-sm">
          <p className="text-lg font-semibold">{t("addTo")}</p>
          {added ? (
            <>
              <p>{t("addedTo", { name: added.name })}</p>
              <div className="flex flex-wrap gap-2">
                <Link href={`/develop/${added.id}`} data-tip={t("tipAddToOpen")} onClick={close} className={buttonClass("primary")}>
                  {t("addToOpen")}
                </Link>
                <Button tip={t("tipAddToStay")} onClick={close}>
                  {t("addToStay")}
                </Button>
              </div>
            </>
          ) : allAnswered(pieces) ? (
            <>
              <p className="text-muted-foreground">{things[0]?.quote ? t("addToPassage") : t("addToWhat", { n: things.length })}</p>
              <div className="space-y-2">
                {open.map((p) => (
                  <Button key={p.id} variant="row" disabled={busy} tip={t("tipAddToThis")} onClick={() => void add(p)}>
                    {essayName(t, p)}
                  </Button>
                ))}
                <Button variant={open.length ? "secondary" : "primary"} disabled={busy} tip={t("tipAddToNew")} onClick={() => void add(null)}>
                  {t("essayNew")}
                </Button>
              </div>
              {things.length === 1 && (
                <Link href={essayHref({ from: things[0].ref, about: things[0].quote })} data-tip={t("tipEssayFrom")} onClick={close} className={buttonClass("secondary")}>
                  {t("essayFrom")}
                </Link>
              )}
            </>
          ) : null}
          {!added && (
            <div>
              <Button size="sm" variant="quiet" tip={t("tipCancel")} onClick={close}>
                {t("cancel")}
              </Button>
            </div>
          )}
          {failed && <p className="text-destructive">{failed}</p>}
        </div>
      )}
    </Sheet>
  );
}

/** "Add to…" as a button of its own. */
export function AddToButton({ things, label, tip }: { things: Thing[]; label?: string; tip?: string }) {
  const { t } = useLang();
  const [adding, setAdding] = useState(false);
  return (
    <>
      <Button size="sm" tip={tip ?? t("tipAddTo")} disabled={!things.length} onClick={() => setAdding(true)}>
        {label ?? t("addTo")}
      </Button>
      {adding && <AddTo things={things} onClosed={() => setAdding(false)} />}
    </>
  );
}

/** Both, as buttons, under a thing that is open. `quote`: one part of it, which goes in the essay; the map shows what the whole rests on. */
export function ThingActions({ thing, quote, map = true }: { thing: string; quote?: string; map?: boolean }) {
  const { t } = useLang();
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {map && (
        <Link href={refMapHref(thing)} data-tip={t("tipShowOnMap")} className={buttonClass("secondary", "sm")}>
          {t("showOnMap")}
        </Link>
      )}
      <AddToButton things={[{ ref: thing, quote }]} />
    </div>
  );
}

/** A row's one menu: both actions, after any of the row's own. `map` false where the map leaves the thing out. */
export function ThingMenu({ thing, name, map = true, items = [] }: { thing: string; name: string; map?: boolean; items?: MenuItem[] }) {
  const { t } = useLang();
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  return (
    <>
      <Menu
        label={`${t("thingMenu")}: ${name}`}
        tip={t("tipThingMenu")}
        items={[
          ...(map ? [{ label: t("showOnMap"), tip: t("tipShowOnMap"), onSelect: () => router.push(refMapHref(thing)) }] : []),
          { label: t("addTo"), tip: t("tipAddTo"), onSelect: () => setAdding(true) },
          ...items,
        ]}
      />
      {adding && <AddTo things={[{ ref: thing }]} onClosed={() => setAdding(false)} />}
    </>
  );
}

/** Text a passage can be picked from: words selected in it bring up "Add to…" for just those. */
export function Passages({ of, children }: { of: string; children: React.ReactNode }) {
  const { t } = useLang();
  const box = useRef<HTMLDivElement>(null);
  const [quote, setQuote] = useState("");
  const [adding, setAdding] = useState<string | null>(null);
  useEffect(() => {
    const look = () => {
      const s = window.getSelection();
      const inside = s && !s.isCollapsed && box.current?.contains(s.anchorNode) && box.current.contains(s.focusNode);
      setQuote(inside ? s.toString().trim().slice(0, ITEMS.quote) : "");
    };
    document.addEventListener("selectionchange", look);
    return () => document.removeEventListener("selectionchange", look);
  }, []);
  return (
    <div ref={box}>
      {children}
      {quote && adding === null && (
        <div className="pointer-events-none fixed inset-x-0 bottom-36 z-40 flex justify-center md:bottom-6">
          {/* The press must not let the words go before they are read. */}
          <Button variant="primary" className="pointer-events-auto shadow-lg" tip={t("tipAddPassage")} onPointerDown={(e) => e.preventDefault()} onClick={() => setAdding(quote)}>
            {t("addPassage")}
          </Button>
        </div>
      )}
      {adding !== null && <AddTo things={[{ ref: of, quote: adding }]} onClosed={() => setAdding(null)} />}
    </div>
  );
}

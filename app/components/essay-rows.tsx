"use client";

// [Writer]
import Link from "next/link";
import { useLang } from "@/hooks/use-lang";
import { formatDate } from "@/lib/format";
import { ESSAY, type Holds, type Stage, stageOf, waitsFor } from "@/lib/writing/essay-shape";
import { List } from "@/components/ui";

export const PIECES = "/api/writing/pieces";

/** A piece as the list shows it, with what its stage is worked out from (`stageOf()`). */
export type EssayRow = Holds & {
  id: string;
  title: string | null;
  brief: string;
  form_key: string | null;
  spoken_id: string | null;
  created_at: string;
  /** When anything in it last changed. */
  touched: string;
};
type T = ReturnType<typeof useLang>["t"];

const isEssay = (p: Pick<EssayRow, "form_key" | "spoken_id">) => p.form_key === ESSAY && !p.spoken_id;
export const essayName = (t: T, p: Pick<EssayRow, "title" | "brief">) => p.title || p.brief.split("\n")[0].slice(0, 120) || t("essayUntitled");
export const stageAt = (p: EssayRow): Stage => stageOf(p, isEssay(p));

/** Essays, one a row: its name, what it waits for, when it was last worked on; each opens where it was left. */
export function EssayRows({ rows }: { rows: EssayRow[] }) {
  const { lang, t } = useLang();
  return (
    <List>
      {rows.map((p) => {
        const waits = waitsFor(p, isEssay(p));
        return (
          <li key={p.id}>
            <Link href={`/develop/${p.id}`} data-tip={t("tipPieceOpen")} className="block px-4 py-3 hover:bg-muted">
              <span className="block font-medium">{essayName(t, p)}</span>
              <span className={`block text-sm ${p.status === "failed" ? "text-destructive" : "text-muted-foreground"}`}>{t(waits.key, { n: waits.n })}</span>
              <span className="block text-xs text-muted-foreground">{formatDate(p.touched, lang)}</span>
            </Link>
          </li>
        );
      })}
    </List>
  );
}

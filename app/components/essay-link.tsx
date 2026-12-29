"use client";

// [Writer]
import { buttonClass } from "@/components/ui";
import Link from "next/link";
import { useLang } from "@/hooks/use-lang";

/** The new essay's address, started from a Brain output or a note (`from`, as `reading:<id>`), from words of the person's own (`about`), from one part of an output (both), or from everything. */
export function essayHref({ from, about }: { from?: string; about?: string } = {}): string {
  const query = [from && `from=${encodeURIComponent(from)}`, about?.trim() && `about=${encodeURIComponent(about.trim().slice(0, 1500))}`].filter(Boolean);
  return `/write/new${query.length ? `?${query.join("&")}` : ""}`;
}

/** An essay started from what is on screen: the same page as any other, with this as its starting point. */
export function EssayLink({ from, about }: { from: string; about?: string }) {
  const { t } = useLang();
  return (
    <Link href={essayHref({ from, about })} data-tip={t("tipEssayFrom")} className={`${buttonClass("secondary", "sm")} mt-1`}>
      {t(about ? "writeIdea" : "essayFrom")}
    </Link>
  );
}

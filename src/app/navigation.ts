// [utils]

import { useMemo } from "react";
import { follow } from "./link";
import { useNotes } from "./shell";

/**
 * `next/navigation` as the plugins run the app's screens: there is no
 * address bar, so the panel keeps the address its screen was opened on, and a
 * move to an address goes where a link to it would (`follow()`).
 */
export function useSearchParams(): URLSearchParams {
  const { at } = useNotes();
  return useMemo(() => new URLSearchParams(at.split("?")[1] ?? ""), [at]);
}

export function useRouter(): { push: (href: string) => void } {
  const shell = useNotes();
  return { push: (href) => follow(shell, href) };
}

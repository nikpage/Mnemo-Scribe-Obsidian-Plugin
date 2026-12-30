// [Writer]

import { useSyncExternalStore } from "react";

/**
 * The essay being worked on, on this device: set by opening one that is not
 * finished or by adding to one, let go by hand or when it is final. While
 * there is one, what it has collected stays within reach on Search and Think.
 */
const KEPT = "scribe-essay";
const heard = new Set<() => void>();

function read(): string | null {
  try {
    return localStorage.getItem(KEPT);
  } catch {
    return null;
  }
}

export function setCurrentEssay(id: string | null): void {
  if (read() === id) return;
  try {
    if (id) localStorage.setItem(KEPT, id);
    else localStorage.removeItem(KEPT);
  } catch {
    // A blocked store: the essay is still reached from Develop.
  }
  for (const hear of heard) hear();
}

export const useCurrentEssay = (): string | null =>
  useSyncExternalStore(
    (hear) => {
      heard.add(hear);
      return () => heard.delete(hear);
    },
    read,
    () => null
  );

// [utils]

import { createContext, useContext } from "react";

/**
 * The app's `components/app-shell.tsx` as the plugins run it: how a note
 * opens — in this app, not in the browser; and how one of the app's
 * other pages opens (`away`, in the browser); and, with no address bar, the
 * address the screen stands at (`at`) and the way to another of the panel's
 * screens (`go`). The notes themselves are asked
 * for by each screen, a page or a number at a time, as in the app.
 */

export type Shell = { open: (id: string) => void; away: (path: string) => void; at: string; go: (href: string) => void };

export const ShellContext = createContext<Shell>({ open: () => {}, away: () => {}, at: "", go: () => {} });

export function useNotes(): Shell {
  return useContext(ShellContext);
}

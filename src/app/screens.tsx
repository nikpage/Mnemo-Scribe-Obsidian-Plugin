// [Guru, Librarian]

import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { SWRConfig } from "swr";
import { useCounts } from "@/hooks/use-notes-page";
import { SearchProvider } from "@/hooks/use-search";
import { BrainOf } from "@/components/what-next";
import { readThink } from "@/lib/note/think";
import { SearchPane } from "@/components/panes/search";
import { NoteAbout } from "@/components/note-about";
import { HomeDashboard } from "@/components/home-dashboard";
import { ConfirmProvider } from "@/components/ui";
import { hearMoves } from "./in-place";
import { ShellContext } from "./shell";

/**
 * The app's own screens in the panel: Home is the app's home dashboard, Think what its Think page opens on top, Search its Search pane with the map (Ask opening Think), This note what its
 * note screen shows beside a note. Built from the app's files; only the parts, the requests
 * and the links are this app's (`./ui`, `./http`, `./link`), so a change to
 * a screen in the app is the same change here.
 */

export type Screen = "home" | "brain" | "search" | "note";

export type ScreenHost = {
  /** The Scribe note open in this app, if any. */
  noteId: string | null;
  /** The app address the screen opens on: Search's map on a tag, Think on Search's question. */
  at?: string;
  /** Opens another of the panel's screens at an app address (`/search…`, `/think…`). */
  go(href: string): void;
  /** Opens a Scribe note in this app; an error in words, or null. */
  open(id: string): Promise<string | null>;
  /** Opens one of the app's pages (Settings, Write) in the browser. */
  away(path: string): void;
};

// Answers are kept between tabs, as the app keeps them between screens; a
// new connection starts a new store.
let kept = new Map();

export function forgetScreens() {
  kept = new Map();
}

function Screens({ screen, host }: { screen: Screen; host: ScreenHost }) {
  // The tags in use and the pinned notes, asked first as the app's shell does.
  const counts = useCounts();
  const [at, setAt] = useState(host.at ?? "");
  useEffect(() => hearMoves(setAt), []);
  const [problem, setProblem] = useState<string | null>(null);
  // A screen draws once, whole: nothing until the numbers are here.
  if (!counts.data) return null;
  const open = (id: string) => void host.open(id).then(setProblem);
  return (
    <ShellContext.Provider value={{ open, away: host.away, at, go: host.go }}>
      {problem && <p className="scribe-error">{problem}</p>}
      {screen === "home" ? (
        <HomeDashboard links={false} />
      ) : screen === "brain" ? (
        <Think at={at} noteId={host.noteId} />
      ) : screen === "search" ? (
        <SearchProvider>
          <SearchPane />
        </SearchProvider>
      ) : (
        host.noteId && <NoteAbout key={host.noteId} id={host.noteId} />
      )}
    </ShellContext.Provider>
  );
}

/** Think on what it was opened on, else on the note open in this app. */
function Think({ at, noteId }: { at: string; noteId: string | null }) {
  const start = readThink(new URLSearchParams(at.split("?")[1] ?? ""));
  const bare = !at.includes("?");
  return <BrainOf key={`${noteId ?? ""}|${at}`} within={start.tags} struck={start.struck} alone={start.alone} centreId={start.note ?? (bare ? (noteId ?? undefined) : undefined)} pick={start.pick} ask={start.ask} />;
}

/** Draws `screen` into `into`; the returned function takes it away again. */
export function mountScreen(into: HTMLElement, screen: Screen, host: ScreenHost): () => void {
  const root = createRoot(into);
  root.render(
    <SWRConfig value={{ provider: () => kept }}>
      <ConfirmProvider>
        <Screens screen={screen} host={host} />
      </ConfirmProvider>
    </SWRConfig>
  );
  return () => root.unmount();
}

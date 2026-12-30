// [utils]

import { api } from "@/lib/api";
import { noteAddress, noteAtUrl } from "@/lib/note/notes-page";
import { type Shell, useNotes } from "./shell";

/**
 * A click on a link: the screen's own handler first. A click it cancelled (the
 * Web's drag that ends on a note) opens nothing, as in the app.
 */
export function clicked<E extends { defaultPrevented: boolean; preventDefault(): void }>(event: E, own: ((event: E) => void) | undefined, go: () => void): void {
  own?.(event);
  const cancelled = event.defaultPrevented;
  event.preventDefault();
  if (!cancelled) go();
}

/**
 * Where an app address leads here. The app links a note by its path
 * (`noteHref()`) or as `/transcript/<id>`; a path is asked of the server, as
 * the app's notes page asks it, and opens the note it names. Search (its map
 * too) and Think are tabs here; the app's other pages open in the browser.
 */
export function follow(shell: Shell, href: string): void {
  if (/^\/(search|think)(\?|$)/.test(href)) return shell.go(href);
  if (/^\/(settings|develop|organise|think|subjects?)(\/|\?|$)/.test(href)) return shell.away(href);
  void idOf(href).then((id) => id && shell.open(id));
}

async function idOf(href: string): Promise<string | null> {
  const id = /^\/transcript\/([^/?#]+)/.exec(href)?.[1];
  if (id) return id;
  const address = noteAddress(href.split(/[?#]/)[0].split("/").filter(Boolean));
  if (!address) return null;
  const found = await api<{ recording: { id: string } | null }>(noteAtUrl(address)).catch(() => null);
  return found?.recording?.id ?? null;
}

/**
 * `next/link` as the plugins run the app's screens: a link to a note opens
 * that note in this app; Settings and Develop,
 * which the panel has not, open in the browser.
 */
export default function Link({ href, className, children, ...rest }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; "data-tip"?: string; "data-note"?: string }) {
  const shell = useNotes();
  return (
    <a
      href="#"
      className={className}
      data-tip={rest["data-tip"]}
      data-note={rest["data-note"]}
      onClick={(event) => clicked(event, rest.onClick, () => follow(shell, href))}
    >
      {children}
    </a>
  );
}

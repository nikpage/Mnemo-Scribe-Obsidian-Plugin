// [Librarian]

/**
 * The app's `lib/note/in-place.ts` as the plugins run it: no address bar, so
 * the screen that is up keeps the address, and a move changes that.
 */
let go: (href: string) => void = () => {};

/** The screen now up hears every move; the returned function lets it go. */
export function hearMoves(hear: (href: string) => void): () => void {
  go = hear;
  return () => {
    if (go === hear) go = () => {};
  };
}

export function moveTo(href: string, replace?: boolean): void {
  void replace;
  go(href);
}

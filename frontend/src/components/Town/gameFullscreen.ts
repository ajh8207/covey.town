// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// F toggles full screen: the page fills the screen and the side panel hides, so only the game
// shows; F again (or Esc, the browser's own way out) returns to the normal Covey.Town layout.
// The whole page goes full screen, not just the game's canvas, so pop-up windows (meetings,
// voting, chat) still show on top of the game.

/** The class on #app-container while the game is full screen. */
export const FULLSCREEN_CLASS = 'game-fullscreen';

/**
 * True if a key press is going into a text box, where F is just a letter.
 *
 * @param target where the key press went
 * @returns whether it is a place to type
 */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!target || typeof (target as HTMLElement).tagName !== 'string') {
    return false;
  }
  const element = target as HTMLElement;
  const tag = element.tagName.toUpperCase();
  return (
    tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || element.isContentEditable === true
  );
}

/** The keys a browser scrolls the page with. */
const SCROLL_KEYS: readonly string[] = [
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  ' ',
  'PageUp',
  'PageDown',
  'Home',
  'End',
];

/**
 * True if this key press would scroll the page and move the game out of view, so it should be
 * stopped: a scroll key pressed while nothing that needs it has the focus. A text box keeps every
 * key, and a focused button or link keeps Space, which presses it.
 *
 * @param event the key press
 * @returns whether to stop the browser's own handling of it
 */
export function isPageScrollKey(
  event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'target'>,
): boolean {
  if (!SCROLL_KEYS.includes(event.key) || event.ctrlKey || event.metaKey || event.altKey) {
    return false;
  }
  if (isTypingTarget(event.target)) {
    return false;
  }
  const tag = ((event.target as HTMLElement | null)?.tagName ?? '').toUpperCase();
  return !(event.key === ' ' && (tag === 'BUTTON' || tag === 'A' || tag === 'SUMMARY'));
}

/**
 * True if this key press should toggle full screen: a plain F, not held down, not typed.
 *
 * @param event the key press
 * @returns whether to toggle
 */
export function isFullscreenKey(
  event: Pick<KeyboardEvent, 'key' | 'repeat' | 'ctrlKey' | 'metaKey' | 'altKey' | 'target'>,
): boolean {
  return (
    (event.key === 'f' || event.key === 'F') &&
    !event.repeat &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.altKey &&
    !isTypingTarget(event.target)
  );
}

/**
 * Puts the page into full screen, or takes it out.
 *
 * @param doc the page
 */
export function toggleGameFullscreen(doc: Document): void {
  const request = doc.fullscreenElement
    ? doc.exitFullscreen?.()
    : doc.documentElement.requestFullscreen?.();
  // The browser can refuse (for example inside some frames); then nothing changes.
  request?.catch(() => undefined);
}

/**
 * Shows only the game while the page is full screen, and the normal layout otherwise.
 *
 * @param doc the page
 * @param appContainer the element holding the game and the side panel
 */
export function syncFullscreenLayout(doc: Document, appContainer: HTMLElement | null): void {
  appContainer?.classList.toggle(FULLSCREEN_CLASS, Boolean(doc.fullscreenElement));
}

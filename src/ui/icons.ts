// Line icons on a 24px grid, 1.5px stroke, round caps/joins (styled via .icon in CSS).
const svg = (body: string) =>
  `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${body}</svg>`;

export const icons = {
  // The mark's arched alcove, without its flame: a window onto a place.
  scenes: svg('<path d="M18 19.25V11a6 6 0 0 0-12 0v8.25h13.5"/>'),
  soundOn: svg(
    '<path d="M4.75 9.75h2.6l4.15-3.6v11.7l-4.15-3.6h-2.6a1 1 0 0 1-1-1v-2.5a1 1 0 0 1 1-1Z"/><path d="M15.25 9.25a4 4 0 0 1 0 5.5"/><path d="M17.9 6.75a7.5 7.5 0 0 1 0 10.5"/>',
  ),
  soundOff: svg(
    '<path d="M4.75 9.75h2.6l4.15-3.6v11.7l-4.15-3.6h-2.6a1 1 0 0 1-1-1v-2.5a1 1 0 0 1 1-1Z"/><path d="m15.5 9.75 4.5 4.5"/><path d="m20 9.75-4.5 4.5"/>',
  ),
  pause: svg('<path d="M9 6.25v11.5"/><path d="M15 6.25v11.5"/>'),
  play: svg(
    '<path d="M8.75 6.6v10.8a.6.6 0 0 0 .92.5l8.3-5.4a.6.6 0 0 0 0-1l-8.3-5.4a.6.6 0 0 0-.92.5Z"/>',
  ),
  enterFullscreen: svg(
    '<path d="M4.75 9V6.25a1.5 1.5 0 0 1 1.5-1.5H9"/><path d="M15 4.75h2.75a1.5 1.5 0 0 1 1.5 1.5V9"/><path d="M19.25 15v2.75a1.5 1.5 0 0 1-1.5 1.5H15"/><path d="M9 19.25H6.25a1.5 1.5 0 0 1-1.5-1.5V15"/>',
  ),
  exitFullscreen: svg(
    '<path d="M9 4.75V7.5A1.5 1.5 0 0 1 7.5 9H4.75"/><path d="M19.25 9H16.5A1.5 1.5 0 0 1 15 7.5V4.75"/><path d="M15 19.25V16.5a1.5 1.5 0 0 1 1.5-1.5h2.75"/><path d="M4.75 15H7.5A1.5 1.5 0 0 1 9 16.5v2.75"/>',
  ),
  settings: svg(
    '<path d="M4.75 7.5h6.5"/><path d="M16.25 7.5h3"/><circle cx="13.75" cy="7.5" r="2.25"/><path d="M4.75 16.5h3"/><path d="M12.75 16.5h6.5"/><circle cx="10.25" cy="16.5" r="2.25"/>',
  ),
  close: svg('<path d="m6.75 6.75 10.5 10.5"/><path d="m17.25 6.75-10.5 10.5"/>'),
  back: svg('<path d="m14.25 6.75-5.25 5.25 5.25 5.25"/>'),
  chevron: svg('<path d="m9.75 6.75 5.25 5.25-5.25 5.25"/>'),
  check: svg('<path d="m6.5 12.5 3.5 3.5 7.5-8"/>'),
  plus: svg('<path d="M12 5.5v13M5.5 12h13"/>'),
} as const;

/**
 * The Hearth mark: one line draws an arched alcove and runs on as the hearthstone; inside,
 * a single flame (upside down, a raindrop). The flame takes --mark-accent when set.
 */
export const MARK_LINE = 'M23.5 26.5V14a9 9 0 0 0-18 0v12.5h21';
export const MARK_FLAME =
  'M14.5 10.5c2.9 3.4 4.5 5.9 4.5 8.1a4.5 4.5 0 0 1-9 0c0-2.2 1.6-4.7 4.5-8.1Z';
export const markSvg = (cls = 'mark') =>
  `<svg class="${cls}" viewBox="0 0 32 32" fill="none" aria-hidden="true" focusable="false"><path class="mark-line" pathLength="1" d="${MARK_LINE}" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/><path class="mark-flame" d="${MARK_FLAME}" fill="var(--mark-accent, currentColor)"/></svg>`;

/** The flame alone, for the sleep timer: it burns lower as the time runs out. */
export const markFlame = `<svg viewBox="9 9 11 15" aria-hidden="true" focusable="false"><path d="${MARK_FLAME}" fill="currentColor"/></svg>`;

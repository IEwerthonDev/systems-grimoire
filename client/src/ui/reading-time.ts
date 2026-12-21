/** WCAG 2.2.1 (AD-190): a notice that does not teach may leave by itself, but only after time to read it. */
export const READ_BASE_MS = 5000;
export const READ_PER_CHAR_MS = 60;

/** Time a short notice stays on screen: 5 s plus 60 ms per character of what it says. */
export function readingMs(text: string): number {
  return READ_BASE_MS + READ_PER_CHAR_MS * [...text.replace(/\s+/g, ' ').trim()].length;
}

export interface ReadingTimer {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

const windowTimer: ReadingTimer = {
  setTimeout: (fn, ms) => window.setTimeout(fn, ms),
  clearTimeout: (h) => window.clearTimeout(h as number),
};

/**
 * Removes `root` (or runs `onDone`) after `readingMs(text)`. The time stops while the pointer is over it or focus is
 * inside it, and starts again in full when they leave.
 */
export function hideAfterReading(
  root: HTMLElement,
  text: string,
  onDone: () => void = () => root.remove(),
  timer: ReadingTimer = windowTimer,
): { cancel(): void } {
  const ms = readingMs(text);
  let handle: unknown = null;
  let hovered = false;
  let focused = false;
  const stop = (): void => {
    if (handle != null) timer.clearTimeout(handle);
    handle = null;
  };
  const arm = (): void => {
    stop();
    if (hovered || focused) return;
    handle = timer.setTimeout(() => {
      handle = null;
      cancel();
      onDone();
    }, ms);
  };
  const enter = (): void => {
    hovered = true;
    stop();
  };
  const leave = (): void => {
    hovered = false;
    arm();
  };
  const focusIn = (): void => {
    focused = true;
    stop();
  };
  const focusOut = (ev: FocusEvent): void => {
    if (root.contains(ev.relatedTarget as Node | null)) return;
    focused = false;
    arm();
  };
  root.addEventListener('pointerenter', enter);
  root.addEventListener('pointerleave', leave);
  root.addEventListener('focusin', focusIn);
  root.addEventListener('focusout', focusOut);
  const cancel = (): void => {
    stop();
    root.removeEventListener('pointerenter', enter);
    root.removeEventListener('pointerleave', leave);
    root.removeEventListener('focusin', focusIn);
    root.removeEventListener('focusout', focusOut);
  };
  arm();
  return { cancel };
}

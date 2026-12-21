/**
 * Cards that teach (AD-190): they never leave on a timer. They close on their button or on Esc, and the last one
 * read can be opened again ("Ver dica de novo" on the current goal).
 */

interface OpenCard {
  root: HTMLElement;
  close: () => void;
}

const open: OpenCard[] = [];
let keyBound = false;

function onKey(ev: KeyboardEvent): void {
  if (ev.key !== 'Escape' || ev.defaultPrevented) return;
  for (let i = open.length - 1; i >= 0; i--) if (!open[i]!.root.isConnected) open.splice(i, 1);
  const top = [...open].reverse().find((c) => !(c.root.dataset.collapsed === 'true' && c.root.dataset.fold === 'hide'));
  if (!top) return;
  const active = document.activeElement;
  const idle = !active || active === document.body || active === document.documentElement;
  if (!top.root.contains(active) && !idle) return;
  ev.preventDefault();
  ev.stopPropagation();
  top.close();
}

/**
 * Esc closes the newest teaching card on screen (and only that) when focus is in it or nowhere; with focus anywhere
 * else (a field, the Grimório, a dialog) Esc belongs to that.
 */
export function closeOnEscape(root: HTMLElement, close: () => void): () => void {
  if (!keyBound && typeof document !== 'undefined') {
    window.addEventListener('keydown', onKey, true);
    keyBound = true;
  }
  const entry = { root, close };
  open.push(entry);
  return () => {
    const i = open.indexOf(entry);
    if (i >= 0) open.splice(i, 1);
  };
}

interface Tip {
  id: string;
  reopen: () => HTMLElement | null;
  root: HTMLElement | null;
}

const tips: Tip[] = [];
const MAX_TIPS = 3;
const listeners = new Set<() => void>();
const notify = (): void => {
  for (const l of listeners) l();
};

/** A teaching card was shown: it can be read again later. The newest one shown or closed is the one reopened. */
export function rememberTip(id: string, root: HTMLElement, reopen: () => HTMLElement | null): void {
  const i = tips.findIndex((tip) => tip.id === id);
  if (i >= 0) tips.splice(i, 1);
  tips.push({ id, reopen, root });
  if (tips.length > MAX_TIPS) tips.shift();
  notify();
}

/** The card was closed by the player: it becomes the first one to read again. */
export function tipClosed(id: string): void {
  const i = tips.findIndex((tip) => tip.id === id);
  if (i < 0) return;
  const [tip] = tips.splice(i, 1);
  tips.push(tip!);
  notify();
}

export function hasTip(): boolean {
  return tips.length > 0;
}

export function lastTipId(): string | null {
  return tips[tips.length - 1]?.id ?? null;
}

/** Opens the last tip again (or moves focus to it, if it is still on screen). */
export function rereadTip(): HTMLElement | null {
  const tip = tips[tips.length - 1];
  if (!tip) return null;
  if (tip.root?.isConnected) {
    if (tip.root.dataset.collapsed === 'true') tip.root.dataset.collapsed = 'false';
    tip.root.querySelector<HTMLElement>('button:not([hidden])')?.focus({ preventScroll: true });
    return tip.root;
  }
  const root = tip.reopen();
  if (root) tip.root = root;
  return root;
}

/** The session ended: its tips go with it. */
export function forgetTips(): void {
  tips.length = 0;
  notify();
}

export function onTipsChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

import { closeOnEscape, rememberTip } from './teaching-card';
import {
  componentDisplayName,
  isQuestSealed,
  missionNumber,
  MISSION_RUNES,
  newRunesOf,
  runeUnlockMission,
  unlockedRunes,
  type ComponentType,
  type MissionId,
  type ProgressState,
} from '@sdq/shared';
import { t, tReplace } from '../i18n/t';
import { runeIcon } from '../theme/runes';
import { isReducedMotion } from '../vfx/motion';
import type { MountPaletteOptions } from './palette';

export interface MissionRunes {
  isLocked(type: ComponentType): boolean;
  /** Runes this visit introduces (the mission is not sealed and nothing after it is). */
  fresh: readonly ComponentType[];
  lockedText(type: ComponentType): string;
  refusal(type: ComponentType): string;
}

const sealedIn = (progress: ProgressState) => (id: MissionId): boolean => isQuestSealed(progress.quests[id]);

/** The Grimório of a track mission (AD-116); null outside the track (sandbox, lab, Ultimato). */
export function missionRunes(missionId: string, progress: ProgressState): MissionRunes | null {
  const sealed = sealedIn(progress);
  const open = unlockedRunes(missionId, sealed);
  if (!open) return null;
  const n = missionNumber(missionId);
  const track = Object.keys(MISSION_RUNES) as MissionId[];
  const beyond = track.slice(n - 1).some(sealed);
  const unlockAt = (type: ComponentType): number => {
    const at = runeUnlockMission(type);
    return at ? missionNumber(at) : 0;
  };
  return {
    isLocked: (type) => !open.has(type),
    fresh: beyond ? [] : newRunesOf(missionId),
    lockedText: (type) => tReplace('runes.unlock.at', { n: unlockAt(type) }),
    refusal: (type) => tReplace('runes.unlock.refused', { name: componentDisplayName(type), n: unlockAt(type) }),
  };
}

export function missionPaletteLock(runes: MissionRunes, onRefused: (type: ComponentType) => void): NonNullable<MountPaletteOptions['lock']> {
  return {
    isLocked: runes.isLocked,
    isNew: (type) => runes.fresh.includes(type),
    onRefused,
    footerKey: 'runes.unlock.footer',
    lockedText: runes.lockedText,
  };
}

const STYLE_ID = 'sdq-rune-unlock-styles';

function injectStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    .sdq-rune-unlock {
      position: fixed; z-index: 58; left: 50%; top: calc(72px + env(safe-area-inset-top, 0px));
      transform: translateX(-50%); width: min(420px, calc(100vw - 24px)); box-sizing: border-box;
      display: grid; gap: 10px; padding: 12px 14px;
      background: var(--g-crypt); color: var(--g-bone);
      border: 1px solid var(--g-arcane); border-radius: var(--g-r-panel);
      box-shadow: 0 0 0 1px var(--g-arcane-night), 0 12px 32px rgba(0, 0, 0, 0.5), 0 0 28px color-mix(in srgb, var(--g-arcane) calc(35% * var(--g-glow, 1)), transparent);
      font: 500 14px/1.4 var(--g-font-body);
      pointer-events: none;
    }
    .sdq-rune-unlock button { pointer-events: auto; }
    .sdq-rune-unlock[data-collapsed="true"] { display: none; }
    .sdq-rune-unlock__head { display: flex; align-items: center; gap: 8px; }
    .sdq-rune-unlock__title { margin: 0; flex: 1; font: 700 18px/1.2 var(--g-font-display); color: var(--g-arcane-hi); }
    .sdq-rune-unlock__close {
      min-width: 36px; min-height: 36px; background: none; border: 0; color: var(--g-dust);
      cursor: pointer; font: 600 18px/1 var(--g-font-body);
    }
    .sdq-rune-unlock__text { margin: 0; color: var(--g-ash); }
    .sdq-rune-unlock__list { display: flex; flex-wrap: wrap; gap: 6px; margin: 0; padding: 0; list-style: none; }
    .sdq-rune-unlock__chip {
      display: inline-flex; align-items: center; gap: 6px; min-height: 32px; padding: 0 10px 0 6px;
      background: var(--g-stone); color: var(--g-bone); border: 1px solid var(--g-line-rune);
      border-radius: var(--g-r-ctl); font: 600 13px var(--g-font-body);
    }
    .sdq-rune-unlock__chip svg { width: 20px; height: 20px; color: var(--g-arcane); }
    .sdq-rune-unlock__open {
      justify-self: end; min-height: 36px; padding: 0 14px; cursor: pointer;
      background: var(--g-arcane); color: var(--g-abyss); border: 0; border-radius: var(--g-r-ctl);
      font: 700 14px var(--g-font-body);
    }
    .sdq-rune-unlock__open:focus-visible, .sdq-rune-unlock__close:focus-visible { outline: 2px solid transparent; box-shadow: var(--g-focus); }
    @media (pointer: coarse) {
      .sdq-rune-unlock__open, .sdq-rune-unlock__close { min-height: var(--g-touch, 44px); }
      .sdq-rune-unlock__close { min-width: var(--g-touch, 44px); }
    }
    @keyframes sdq-rune-unlock-in {
      0% { opacity: 0; transform: translateX(-50%) translateY(-12px); }
      100% { opacity: 1; transform: translateX(-50%) translateY(0); }
    }
    @keyframes sdq-rune-unlock-glint {
      0% { border-color: var(--g-arcane-hi); background: var(--g-arcane-night); }
      100% { border-color: var(--g-line-rune); background: var(--g-stone); }
    }
    .sdq-rune-unlock[data-motion="on"] { animation: sdq-rune-unlock-in 320ms cubic-bezier(0.2, 0.8, 0.2, 1) both; }
    .sdq-rune-unlock[data-motion="on"] .sdq-rune-unlock__chip { animation: sdq-rune-unlock-glint 900ms ease-out 380ms both; }
  `;
  document.head.append(style);
}

const rectsOverlap = (a: DOMRect, b: DOMRect): boolean =>
  a.width > 0 && a.height > 0 && b.width > 0 && b.height > 0 && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/**
 * The "Runa nova!" moment: the runes this mission brings and a way to the Grimório. It teaches, so it never leaves on a
 * timer (AD-190): the close button, "Adicionar aqui" or Esc close it; a tap elsewhere folds it away (it never stands
 * between a tap and a button) and "Ver dica de novo" on the current goal brings it back.
 * Returns null without showing anything when it would cover `blockedBy` (the caller shows it again later).
 */
export function showRuneUnlock(
  host: HTMLElement,
  runes: readonly ComponentType[],
  options: { storage?: Storage; onOpen?: () => void; blockedBy?: HTMLElement | null } = {},
): HTMLElement | null {
  if (runes.length === 0) return null;
  injectStyles();
  host.querySelector('[data-testid="rune-unlock"]')?.remove();
  const root = document.createElement('section');
  root.className = 'sdq-rune-unlock';
  root.setAttribute('data-testid', 'rune-unlock');
  root.setAttribute('role', 'status');
  root.dataset.motion = isReducedMotion(options.storage) ? 'off' : 'on';
  const head = document.createElement('div');
  head.className = 'sdq-rune-unlock__head';
  const title = document.createElement('h2');
  title.className = 'sdq-rune-unlock__title';
  title.textContent = t(runes.length === 1 ? 'runes.unlock.one' : 'runes.unlock.many');
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'sdq-rune-unlock__close';
  close.textContent = '×';
  close.setAttribute('aria-label', t('notice.close'));
  close.setAttribute('data-testid', 'rune-unlock-close');
  head.append(title, close);
  const text = document.createElement('p');
  text.className = 'sdq-rune-unlock__text';
  text.textContent = t('runes.unlock.text');
  const list = document.createElement('ul');
  list.className = 'sdq-rune-unlock__list';
  for (const type of runes) {
    const li = document.createElement('li');
    li.className = 'sdq-rune-unlock__chip';
    li.setAttribute('data-rune', type);
    li.append(runeIcon(type), document.createTextNode(componentDisplayName(type)));
    list.append(li);
  }
  root.append(head, text, list);
  let release: () => void = () => undefined;
  const dismiss = (): void => {
    release();
    document.removeEventListener('pointerdown', onOutside, true);
    root.remove();
  };
  /* AD-190: a tap elsewhere means the player wants to act: the card folds away (not closed) and "Ver dica de novo" brings it back */
  const onOutside = (event: Event): void => {
    if (!root.isConnected) {
      document.removeEventListener('pointerdown', onOutside, true);
      return;
    }
    const target = event.target as Node;
    if (root.contains(target)) return;
    if (target instanceof Element && target.closest('[data-overlay-card] button, [data-testid="mission-tip-reread"]')) return;
    root.dataset.collapsed = 'true';
  };
  if (options.onOpen) {
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'sdq-rune-unlock__open';
    open.setAttribute('data-testid', 'rune-unlock-open');
    open.textContent = t('runes.unlock.open');
    open.addEventListener('click', () => {
      dismiss();
      options.onOpen?.();
    });
    root.append(open);
  }
  close.addEventListener('click', dismiss);
  host.append(root);
  if (options.blockedBy?.isConnected && rectsOverlap(root.getBoundingClientRect(), options.blockedBy.getBoundingClientRect())) {
    root.remove();
    return null;
  }
  release = closeOnEscape(root, dismiss);
  root.dataset.collapsed = 'false';
  root.dataset.fold = 'hide';
  document.addEventListener('pointerdown', onOutside, true);
  rememberTip('rune-unlock', root, () => (host.isConnected ? showRuneUnlock(host, runes, { ...options, blockedBy: null }) : null));
  return root;
}

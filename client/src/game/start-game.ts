import { mountBlueprintCanvas, type BlueprintCanvas } from '../blueprint/blueprint-canvas';
import { bootstrapApp, leaveForLanding, reenterFromUrl } from '../bootstrap';
import { applyDocumentLanguage, getLocale } from '../i18n/locale';
import { applyPalettePreference, PALETTE_CHANGE_EVENT, watchSystemScheme } from '../theme/palette-preference';
import { playSfx } from '../audio/sfx';
import { startResponsiveLayout } from '../ui/responsive';
import { watchKeyboardInset, watchLayoutBand } from '../ui/breakpoints';
import { e2eHooksEnabled, installE2eHooks } from '../e2e-hooks';

let started = false;

/**
 * Monta o jogo uma vez (Quadro de missões, canvas, painéis). Carregado sob demanda ao entrar em /play.
 * Já montado, um /play?ultimato= vindo da landing abre a corrida.
 */
export function startGame(app: HTMLElement): void {
  if (started) {
    reenterFromUrl(app, document.getElementById('blueprint-root'));
    return;
  }
  started = true;
  applyPalettePreference();
  watchSystemScheme();
  window.addEventListener(PALETTE_CHANGE_EVENT, () => playSfx('palette'));
  const blueprintHost =
    (document.getElementById('blueprint-root') as HTMLElement | null) ??
    (() => {
      const el = document.createElement('div');
      el.id = 'blueprint-root';
      app.prepend(el);
      return el;
    })();

  try {
    const blueprint: BlueprintCanvas = mountBlueprintCanvas(blueprintHost);
    (window as Window & { __BLUEPRINT__?: BlueprintCanvas }).__BLUEPRINT__ = blueprint;
  } catch {
    // UI still boots for tests / headless
  }

  applyDocumentLanguage(getLocale());
  startResponsiveLayout();
  watchLayoutBand();
  watchKeyboardInset();
  if (e2eHooksEnabled({ DEV: import.meta.env.DEV, VITE_E2E_HOOKS: import.meta.env.VITE_E2E_HOOKS })) installE2eHooks();
  bootstrapApp(app, blueprintHost);
}

/** A landing entrou por cima do jogo: a tela do jogo é desmontada (horda parada, efeitos e sons fora). */
export function leaveGame(app: HTMLElement): void {
  if (!started) return;
  leaveForLanding(app, document.getElementById('blueprint-root'));
}

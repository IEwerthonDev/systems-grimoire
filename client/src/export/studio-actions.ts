import type { ArchitectureGraph } from '@sdq/shared';
import { getLocale } from '../i18n/locale';
import { t, tReplace } from '../i18n/t';
import { showAppNotice } from '../ui/app-notice';

/** Endereço de produção no fim do vídeo (o mesmo da landing; importar de lá traria a landing para o /play). */
const GAME_URL = 'https://systems-grimoire.vercel.app';

/**
 * Botões do "Mais ações" para o import de YAML (AD-173) e o vídeo vertical (AD-175). O código pesado (parser, janela,
 * roteiro e gravação) vem por import dinâmico no clique: nem a landing nem a entrada do /play pagam por ele.
 */
export interface ImportButtonOptions {
  host: HTMLElement;
  getGraph(): ArchitectureGraph;
  applyGraph(graph: ArchitectureGraph): void;
  beforeOpen?(): void;
}

function notice(host: HTMLElement, message: string, testId: string, body?: HTMLElement): void {
  host.querySelector(`[data-testid="${testId}"]`)?.remove();
  showAppNotice(host, message, { testId, closeLabel: t('notice.close'), ...(body ? { body } : { timeoutMs: 8000 }) }).classList.add('sdq-app-notice--canvas');
}

export function openImportDialog(opts: ImportButtonOptions): void {
  opts.beforeOpen?.();
  void import('../import/import-dialog').then(({ mountImportDialog }) => {
    const current = opts.getGraph();
    mountImportDialog({
      hasDrawing: current.nodes.length > 0,
      onApply: (graph, pieces) => {
        opts.applyGraph({ ...graph, ...(current.simulation ? { simulation: { ...current.simulation, running: false } } : {}) });
        notice(opts.host, tReplace('infraImport.done', { n: pieces }), 'import-yaml-done');
      },
    });
  });
}

export function createImportButton(opts: ImportButtonOptions): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.setAttribute('data-testid', 'import-yaml');
  button.textContent = t('infraImport.button');
  button.addEventListener('click', () => openImportDialog(opts));
  return button;
}

export interface VideoButtonOptions {
  host: HTMLElement;
  problemId: string;
  getGraph(): ArchitectureGraph;
  getMissionTitle(): string | null;
  beforeStart?(): void;
}

function setState(state: NonNullable<typeof window.__GAME_STATE__.videoExport>): void {
  if (typeof window !== 'undefined' && window.__GAME_STATE__) window.__GAME_STATE__.videoExport = state;
}

function download(url: string, name: string): void {
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.rel = 'noopener';
  document.body.append(a);
  a.click();
  a.remove();
}

let lastUrl: string | null = null;
let recording: AbortController | null = null;

/** Sair do canvas no meio da gravação: para o vídeo, sem baixar nem avisar depois em outra tela. */
export function cancelVideoExport(): void {
  recording?.abort();
  recording = null;
}

/**
 * O navegador grava vídeo de canvas? Sem MediaRecorder (o WebKit do Playwright no Linux, Safari antigo) ou sem
 * `captureStream`, o clique diz isso na hora, sem baixar o módulo do vídeo.
 */
export function canRecordVideo(): boolean {
  return typeof MediaRecorder !== 'undefined' && typeof HTMLCanvasElement !== 'undefined' && typeof HTMLCanvasElement.prototype.captureStream === 'function';
}

export function startVideoExport(button: HTMLButtonElement | null, opts: VideoButtonOptions): void {
  if (button?.getAttribute('aria-busy') === 'true') return;
  const graph = opts.getGraph();
  if (graph.nodes.length === 0) {
    notice(opts.host, t('video.empty'), 'video-export-empty');
    return;
  }
  if (!canRecordVideo()) {
    setState({ status: 'unsupported', bytes: 0, mimeType: '', durationMs: 0 });
    notice(opts.host, t('video.unsupported'), 'video-export-failed');
    return;
  }
  opts.beforeStart?.();
  const label = button?.textContent ?? '';
  button?.setAttribute('aria-busy', 'true');
  if (button) button.textContent = tReplace('video.recording', { pct: 0 });
  setState({ status: 'recording', bytes: 0, mimeType: '', durationMs: 0 });
  const locale = getLocale();
  const control = new AbortController();
  recording = control;
  void import('./video-export')
    .then(async ({ recordDesignVideo, VideoUnsupportedError }) => {
      try {
        if (control.signal.aborted) throw new DOMException('cancelled', 'AbortError');
        const result = await recordDesignVideo(
          { graph, problemId: opts.problemId, missionTitle: opts.getMissionTitle(), locale, url: GAME_URL },
          (pct) => {
            if (button) button.textContent = tReplace('video.recording', { pct });
          },
          control.signal,
        );
        if (lastUrl) URL.revokeObjectURL(lastUrl);
        lastUrl = URL.createObjectURL(result.blob);
        const name = `systems-grimoire-${new Date().toISOString().slice(0, 10)}.${result.extension}`;
        download(lastUrl, name);
        setState({ status: 'done', bytes: result.blob.size, mimeType: result.mimeType, durationMs: result.durationMs });
        const again = document.createElement('a');
        again.href = lastUrl;
        again.download = name;
        again.className = 'sdq-btn';
        again.setAttribute('data-testid', 'video-export-again');
        again.style.cssText = 'display:inline-flex;align-items:center;min-height:44px;margin-top:8px;';
        again.textContent = t('video.download');
        notice(opts.host, tReplace('video.ready', { seconds: Math.round(result.durationMs / 1000), format: result.extension.toUpperCase() }), 'video-export-ready', again);
      } catch (error) {
        if (control.signal.aborted) {
          setState({ status: 'cancelled', bytes: 0, mimeType: '', durationMs: 0 });
          return;
        }
        setState({ status: error instanceof VideoUnsupportedError ? 'unsupported' : 'failed', bytes: 0, mimeType: '', durationMs: 0 });
        notice(opts.host, t(error instanceof VideoUnsupportedError ? 'video.unsupported' : 'video.failed'), 'video-export-failed');
      }
    })
    .finally(() => {
      if (recording === control) recording = null;
      button?.removeAttribute('aria-busy');
      if (button) button.textContent = label || t('video.button');
    });
}

export function createVideoButton(opts: VideoButtonOptions): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.setAttribute('data-testid', 'video-export');
  button.textContent = t('video.button');
  button.addEventListener('click', () => startVideoExport(button, opts));
  return button;
}

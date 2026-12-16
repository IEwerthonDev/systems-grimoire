import {
  computeShareVerdict,
  evaluateSimulation,
  findHeadroom,
  mentionsRealBrand,
  neutralizeRealBrands,
  normalizeGraph,
  getComponentMeta,
  SANDBOX_PROBLEM_ID,
  type ArchitectureGraph,
} from '@sdq/shared';
import { t, tReplace } from '../i18n/t';
import { verdictSummary } from '../share/shared-verdict';
import { resolveToken } from '../theme/tokens';
import { drawVideoFrame, type VideoTexts, type VideoTheme } from './video-render';
import { buildVideoScript, frameAt, type VideoScript } from './video-script';

export interface VideoRequest {
  graph: ArchitectureGraph;
  problemId: string;
  /** Título da missão no idioma do jogador; null no Laboratório. */
  missionTitle: string | null;
  locale: 'pt-BR' | 'en';
  /** Endereço do jogo no fim do vídeo. */
  url: string;
}

export interface VideoResult {
  blob: Blob;
  mimeType: string;
  extension: 'mp4' | 'webm';
  durationMs: number;
}

export class VideoUnsupportedError extends Error {}

/**
 * MP4 só com H.264 (o que toda rede aceita; VP9 dentro de MP4 não toca em todo lugar); senão WebM; `video/mp4` sem codec
 * por último, para o Safari, que grava só MP4 (H.264 de fábrica) e pode recusar o perfil escrito por extenso.
 */
const MIME_CANDIDATES = ['video/mp4;codecs=avc1.42E01E', 'video/mp4;codecs=avc1.4D401F', 'video/mp4;codecs=avc1', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'];

export function pickVideoMime(isSupported: (mime: string) => boolean): string | null {
  return MIME_CANDIDATES.find((m) => isSupported(m)) ?? null;
}

function safe(label: string, locale: 'pt-BR' | 'en'): string {
  const neutral = neutralizeRealBrands(label, locale);
  return mentionsRealBrand(neutral) ? '' : neutral;
}

/** O que o vídeo mostra: o desenho na carga dele, o gargalo e o veredito determinístico do juiz (o mesmo do link). */
export function videoContent(req: VideoRequest): { script: VideoScript; texts: VideoTexts } {
  const graph = normalizeGraph(req.graph);
  const ev = evaluateSimulation(graph, null);
  const headroom = findHeadroom(graph);
  const verdict = computeShareVerdict(req.problemId, graph, new Date());
  const fmt = new Intl.NumberFormat(req.locale === 'en' ? 'en-US' : 'pt-BR', { maximumFractionDigits: 0 });
  const labeled: ArchitectureGraph = {
    ...graph,
    nodes: graph.nodes.map((n) => ({ ...n, label: safe(n.label, req.locale) || getComponentMeta(n.type).label })),
  };
  const weakest = headroom?.bottleneckId ? labeled.nodes.find((n) => n.id === headroom.bottleneckId) ?? null : null;
  /* gargalo é o que já aperta na carga do desenho; com folga, é só o primeiro a apertar (sem pulsar) */
  const straining = weakest !== null && (ev.nodes[weakest.id] ?? 'ok') !== 'ok';
  const script = buildVideoScript({ graph: labeled, pressures: ev.nodes, edgeRps: ev.edgeRps, bottleneckId: straining ? weakest.id : null });
  const bottleneck = weakest;
  const maxRps = fmt.format(headroom?.maxRps ?? 0);
  const mission = req.problemId !== SANDBOX_PROBLEM_ID && verdict?.kind === 'mission' && verdict.score != null && verdict.status;
  const texts: VideoTexts = {
    brand: 'Systems Grimoire',
    title: req.missionTitle ? tReplace('video.title.mission', { mission: req.missionTitle }, req.locale) : t('video.title.lab', req.locale),
    phase: {
      build: t('video.phase.build', req.locale),
      horde: tReplace('video.phase.horde', { rps: fmt.format(ev.ingressRps) }, req.locale),
      result: t('video.phase.result', req.locale),
    },
    result: {
      headline: bottleneck ? tReplace(straining ? 'video.result.bottleneck' : 'video.result.firstToStrain', { name: bottleneck.label }, req.locale) : tReplace('video.result.noBottleneck', { rps: maxRps }, req.locale),
      detail: bottleneck ? tReplace('video.result.holds', { rps: maxRps }, req.locale) : `${fmt.format(ev.servedRps)} req/s`,
      verdict: mission ? `${verdict.score}/100 · ${t(`verdict.${verdict.status}`, req.locale)}` : verdict ? verdictSummary(verdict) : null,
      sealed: mission ? (verdict.seal ?? false) : null,
      sealText: mission ? t(verdict.seal ? 'video.result.sealed' : 'video.result.unsealed', req.locale) : null,
    },
    end: { cta: t('video.end.cta', req.locale), url: req.url.replace(/^https?:\/\//, ''), play: t('video.end.play', req.locale) },
  };
  return { script, texts };
}

function readTheme(): VideoTheme {
  const root = document.documentElement;
  const css = getComputedStyle(root);
  const font = (name: string, fallback: string): string => css.getPropertyValue(name).trim() || fallback;
  return {
    color: (token) => resolveToken(token, root),
    display: font('--g-font-display', 'Georgia, serif'),
    body: font('--g-font-body', 'system-ui, sans-serif'),
    mono: font('--g-font-mono', 'monospace'),
  };
}

/**
 * Grava o vídeo em tempo real (AD-175): MediaRecorder sobre o `captureStream` de um canvas fora da tela,
 * redesenhado por temporizador (rAF para em aba escondida). A duração é o relógio entre o início e o fim da gravação.
 */
/** A gravação foi cancelada (o jogador saiu do canvas): nada baixa. */
export class VideoCancelledError extends Error {}

export async function recordDesignVideo(req: VideoRequest, onProgress: (pct: number) => void = () => undefined, signal?: AbortSignal): Promise<VideoResult> {
  const canvas = document.createElement('canvas');
  if (typeof MediaRecorder === 'undefined' || typeof canvas.captureStream !== 'function') throw new VideoUnsupportedError();
  const mimeType = pickVideoMime((m) => MediaRecorder.isTypeSupported(m));
  if (!mimeType) throw new VideoUnsupportedError();
  const { script, texts } = videoContent(req);
  canvas.width = script.width;
  canvas.height = script.height;
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:fixed;left:-20000px;top:0;width:108px;height:192px;pointer-events:none;';
  document.body.append(canvas);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    canvas.remove();
    throw new VideoUnsupportedError();
  }
  const theme = readTheme();
  if (document.fonts?.load) {
    await Promise.all([document.fonts.load(`700 72px ${theme.display}`), document.fonts.load(`600 40px ${theme.body}`), document.fonts.load(`600 36px ${theme.mono}`)]).catch(() => undefined);
  }
  drawVideoFrame(ctx, script, frameAt(script, 0), theme, texts);
  const stream = canvas.captureStream(script.fps);
  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 6_000_000 });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data.size > 0) chunks.push(ev.data);
  };
  const stopped = new Promise<void>((resolve, reject) => {
    recorder.onstop = () => resolve();
    recorder.onerror = () => reject(new Error('recorder error'));
  });
  try {
    recorder.start(500);
    const started = performance.now();
    await new Promise<void>((resolve) => {
      const tick = (): void => {
        if (signal?.aborted) return resolve();
        const elapsed = performance.now() - started;
        drawVideoFrame(ctx, script, frameAt(script, elapsed), theme, texts);
        onProgress(Math.min(99, Math.round((elapsed / script.durationMs) * 100)));
        if (elapsed >= script.durationMs + 1000 / script.fps) resolve();
        else setTimeout(tick, 1000 / script.fps);
      };
      tick();
    });
    const durationMs = Math.round(performance.now() - started);
    recorder.stop();
    await stopped;
    stream.getTracks().forEach((track) => track.stop());
    if (signal?.aborted) throw new VideoCancelledError();
    const type = mimeType.split(';')[0]!;
    onProgress(100);
    return { blob: new Blob(chunks, { type }), mimeType: type, extension: type === 'video/mp4' ? 'mp4' : 'webm', durationMs };
  } finally {
    canvas.remove();
  }
}

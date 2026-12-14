import { CATEGORY_RARITY, getComponentMeta, type ComponentType } from '@sdq/shared';
import type { ColorToken } from '../theme/palettes';
import { ARCH_AREA, type VideoFrame, type VideoScript } from './video-script';

/** Cores e fontes da paleta ativa, lidas uma vez antes de gravar (o vídeo sai com a paleta do jogador). */
export interface VideoTheme {
  color(token: ColorToken): string;
  display: string;
  body: string;
  mono: string;
}

export interface VideoTexts {
  brand: string;
  title: string;
  phase: { build: string; horde: string; result: string };
  result: { headline: string; detail: string; verdict: string | null; sealed: boolean | null; sealText: string | null };
  end: { cta: string; url: string; play: string };
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, weight: string, size: number, family: string, min = 14): number {
  let s = size;
  ctx.font = `${weight} ${s}px ${family}`;
  while (s > min && ctx.measureText(text).width > maxWidth) {
    s -= 2;
    ctx.font = `${weight} ${s}px ${family}`;
  }
  return s;
}

function ellipsis(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) out = out.slice(0, -1);
  return `${out}…`;
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width <= maxWidth || !line) line = next;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = ellipsis(ctx, `${kept[maxLines - 1]} ${lines.slice(maxLines).join(' ')}`, maxWidth);
    return kept;
  }
  return lines;
}

function rarityColor(theme: VideoTheme, type: ComponentType): string {
  let category: keyof typeof CATEGORY_RARITY = 'compute';
  try {
    category = getComponentMeta(type).category;
  } catch {
    /* tipo antigo: cor de computação */
  }
  return theme.color(CATEGORY_RARITY[category]);
}

function runeName(type: ComponentType): string {
  try {
    return getComponentMeta(type).label;
  } catch {
    return type;
  }
}

function hexagon(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i - Math.PI / 2;
    const x = cx + r * Math.cos(a);
    const y = cy + r * Math.sin(a);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

/** Desenha um quadro do roteiro no canvas 2D de 1080×1920. */
export function drawVideoFrame(ctx: CanvasRenderingContext2D, script: VideoScript, frame: VideoFrame, theme: VideoTheme, texts: VideoTexts): void {
  const { width: W, height: H } = script;
  const c = theme.color;
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, c('abyss'));
  bg.addColorStop(1, c('crypt'));
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = c('arcane');
  ctx.font = `600 34px ${theme.mono}`;
  ctx.fillText(texts.brand.toUpperCase(), W / 2, 110);
  ctx.fillStyle = c('bone');
  ctx.font = `700 72px ${theme.display}`;
  const titleLines = wrap(ctx, texts.title, W - 120, 2);
  titleLines.forEach((line, i) => ctx.fillText(line, W / 2, 200 + i * 80));
  const caption = frame.phase === 'build' ? texts.phase.build : frame.phase === 'horde' ? texts.phase.horde : texts.phase.result;
  ctx.fillStyle = frame.phase === 'horde' ? c('warn') : c('ash');
  fitText(ctx, caption, W - 160, '600', 44, theme.body);
  ctx.fillText(caption, W / 2, 200 + titleLines.length * 80 + 30);

  const byId = new Map(script.nodes.map((n) => [n.id, n]));
  const frameNode = new Map(frame.nodes.map((n) => [n.id, n]));
  const { w: cw, h: ch } = script.card;

  ctx.lineCap = 'round';
  for (const [i, e] of script.edges.entries()) {
    const progress = frame.edges[i]!.progress;
    if (progress <= 0) continue;
    const a = byId.get(e.from)!;
    const b = byId.get(e.to)!;
    const x = a.x + (b.x - a.x) * progress;
    const y = a.y + (b.y - a.y) * progress;
    ctx.strokeStyle = c('line-rune');
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(x, y);
    ctx.stroke();
    if (progress >= 1) {
      const angle = Math.atan2(b.y - a.y, b.x - a.x);
      const dist = Math.min(Math.abs((cw / 2) / (Math.cos(angle) || 1e-6)), Math.abs((ch / 2) / (Math.sin(angle) || 1e-6))) + 6;
      const tipX = b.x - Math.cos(angle) * dist;
      const tipY = b.y - Math.sin(angle) * dist;
      ctx.fillStyle = c('line-rune');
      ctx.beginPath();
      ctx.moveTo(tipX, tipY);
      ctx.lineTo(tipX - Math.cos(angle - 0.45) * 22, tipY - Math.sin(angle - 0.45) * 22);
      ctx.lineTo(tipX - Math.cos(angle + 0.45) * 22, tipY - Math.sin(angle + 0.45) * 22);
      ctx.closePath();
      ctx.fill();
    }
  }

  const edgeById = new Map(script.edges.map((e) => [e.id, e]));
  for (const p of frame.particles) {
    const e = edgeById.get(p.edgeId)!;
    const a = byId.get(e.from)!;
    const b = byId.get(e.to)!;
    const hot = b.bottleneck || b.pressure === 'hot';
    ctx.fillStyle = hot ? c('hot') : c('arcane-hi');
    ctx.beginPath();
    ctx.arc(a.x + (b.x - a.x) * p.at, a.y + (b.y - a.y) * p.at, 9, 0, Math.PI * 2);
    ctx.fill();
  }

  const dimmed = frame.phase === 'end' ? 1 - frame.endAlpha : 1;
  for (const n of script.nodes) {
    const f = frameNode.get(n.id)!;
    if (f.alpha <= 0) continue;
    ctx.save();
    ctx.globalAlpha = f.alpha * dimmed;
    ctx.translate(n.x, n.y);
    ctx.scale(f.scale, f.scale);
    const stateColor = f.tint === 'idle' ? rarityColor(theme, n.type) : c(f.tint);
    if (f.pulse > 0) {
      ctx.shadowColor = c('hot');
      ctx.shadowBlur = 20 + 40 * f.pulse;
    }
    roundRect(ctx, -cw / 2, -ch / 2, cw, ch, 16);
    ctx.fillStyle = c('stone');
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = f.tint === 'idle' ? 4 : 7;
    ctx.strokeStyle = stateColor;
    ctx.stroke();
    ctx.fillStyle = rarityColor(theme, n.type);
    roundRect(ctx, -cw / 2, -ch / 2, 12, ch, 6);
    ctx.fill();
    ctx.fillStyle = c('ash');
    const small = Math.max(14, Math.round(ch * 0.22));
    ctx.font = `600 ${small}px ${theme.mono}`;
    ctx.fillText(ellipsis(ctx, runeName(n.type), cw - 36), 6, -ch * 0.22);
    ctx.fillStyle = c('bone');
    const label = `${n.label}${n.replicas > 1 ? ` ×${n.replicas}` : ''}`;
    fitText(ctx, label, cw - 36, '700', Math.round(ch * 0.34), theme.body, 14);
    ctx.fillText(ellipsis(ctx, label, cw - 36), 6, ch * 0.16);
    ctx.restore();
  }

  if (frame.resultAlpha > 0 && frame.phase !== 'end') {
    ctx.save();
    ctx.globalAlpha = frame.resultAlpha;
    const top = ARCH_AREA.y + ARCH_AREA.h + 40;
    const boxH = 360;
    roundRect(ctx, 60, top, W - 120, boxH, 28);
    ctx.fillStyle = c('crypt');
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = c('line-gold');
    ctx.stroke();
    const hasSeal = texts.result.sealed !== null;
    const textX = hasSeal ? W / 2 - 90 : W / 2;
    const textW = hasSeal ? W - 380 : W - 200;
    ctx.fillStyle = c('bone');
    fitText(ctx, texts.result.headline, textW, '700', 60, theme.display, 28);
    ctx.fillText(ellipsis(ctx, texts.result.headline, textW), textX, top + 90);
    ctx.fillStyle = c('ash');
    fitText(ctx, texts.result.detail, textW, '600', 42, theme.body, 22);
    ctx.fillText(texts.result.detail, textX, top + 175);
    if (texts.result.verdict) {
      ctx.fillStyle = c('arcane-hi');
      fitText(ctx, texts.result.verdict, textW, '600', 36, theme.mono, 18);
      ctx.fillText(ellipsis(ctx, texts.result.verdict, textW), textX, top + 260);
    }
    if (hasSeal) {
      const sx = W - 230;
      const sy = top + boxH / 2 - 10;
      hexagon(ctx, sx, sy, 100);
      ctx.fillStyle = texts.result.sealed ? c('line-gold') : c('stone');
      ctx.fill();
      ctx.lineWidth = 6;
      ctx.strokeStyle = texts.result.sealed ? c('unique') : c('line-iron');
      ctx.stroke();
      ctx.fillStyle = texts.result.sealed ? c('abyss') : c('ash');
      fitText(ctx, texts.result.sealText ?? '', 150, '700', 30, theme.body, 16);
      wrap(ctx, texts.result.sealText ?? '', 150, 2).forEach((line, i, all) => ctx.fillText(line, sx, sy + (i - (all.length - 1) / 2) * 34));
    }
    ctx.restore();
  }

  if (frame.endAlpha > 0) {
    ctx.save();
    ctx.globalAlpha = frame.endAlpha;
    ctx.fillStyle = c('abyss');
    ctx.globalAlpha = frame.endAlpha * 0.94;
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = frame.endAlpha;
    ctx.fillStyle = c('arcane');
    ctx.font = `700 96px ${theme.display}`;
    ctx.fillText(texts.brand, W / 2, H / 2 - 260);
    ctx.fillStyle = c('bone');
    ctx.font = `600 52px ${theme.body}`;
    wrap(ctx, texts.end.cta, W - 160, 2).forEach((line, i) => ctx.fillText(line, W / 2, H / 2 - 110 + i * 64));
    ctx.fillStyle = c('arcane-hi');
    fitText(ctx, texts.end.url, W - 120, '700', 60, theme.mono, 28);
    ctx.fillText(texts.end.url, W / 2, H / 2 + 80);
    ctx.fillStyle = c('ash');
    ctx.font = `500 40px ${theme.body}`;
    ctx.fillText(texts.end.play, W / 2, H / 2 + 170);
    ctx.restore();
  }
}


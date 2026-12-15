import { computeShareStats, type StoredDuel } from '@sdq/shared';
import {
  BRAND_NAME,
  CARD_COLORS,
  CARD_HEIGHT,
  CARD_MIN_FONT,
  CARD_WIDTH,
  CARD_ZONES,
  fitSize,
  missionTitle,
  sealInnerWidth,
  starfieldFrom,
  text,
  TONE_COLOR,
  type CardSeal,
  type CardText,
  type SealTone,
  type ShareCardLayout,
} from './card-layout';

const COPY = {
  'pt-BR': {
    title: 'Duelo',
    toBeat: 'Nota a bater',
    anon: 'Alguém',
    stars: (n: number, t: number) => `${n}/${t} estrelas`,
    sealed: 'com selo',
    cost: 'Custo',
    perMonth: '/mês',
    p99: 'p99',
    question: 'Você desenha melhor?',
    hidden: ['O desenho fica oculto', 'até você responder'],
  },
  en: {
    title: 'Duel',
    toBeat: 'Score to beat',
    anon: 'Someone',
    stars: (n: number, t: number) => `${n}/${t} stars`,
    sealed: 'sealed',
    cost: 'Cost',
    perMonth: '/mo',
    p99: 'p99',
    question: 'Can you design it better?',
    hidden: ['The design stays hidden', 'until you answer'],
  },
} as const;

const TONE: Record<StoredDuel['challenger']['status'], SealTone> = { PASS: 'pass', PARTIAL: 'partial', FAIL: 'fail' };

/**
 * Prévia 1200×630 do `/duelo/<slug>` (AD-182): à esquerda "Duelo", a missão, a nota a bater no selo, o apelido e dois
 * números (custo e p99); à direita o céu sem constelação, com a pergunta e o aviso de que o desenho fica oculto. O grafo do
 * desafiante não entra em nada daqui (nem nas estrelas do céu, que saem do slug): seria entregar a resposta.
 */
export function layoutDuelCard(duel: Pick<StoredDuel, 'problemId' | 'lang' | 'challenger'>, slug: string): ShareCardLayout {
  const lang = duel.lang;
  const c = COPY[lang];
  const ch = duel.challenger;
  const nf = new Intl.NumberFormat(lang === 'en' ? 'en-US' : 'pt-BR');
  const L = CARD_ZONES.left;
  const texts: CardText[] = [];

  const SEAL_R = 75;
  const titleSize = 84;
  const height = Math.round(titleSize * 0.8) + 54 + 26 + SEAL_R * 2 + 62 + 58 + 13;
  let y = L.y + Math.max(0, (L.h - height) / 2) + Math.round(titleSize * 0.8);
  texts.push(text(c.title, L.x, y, titleSize, 'display', CARD_COLORS.bone, L.w));
  y += 54;
  texts.push(text(missionTitle(duel.problemId, lang), L.x, y, CARD_MIN_FONT, 'body', CARD_COLORS.arcane, L.w));

  const tone = TONE[ch.status];
  const color = TONE_COLOR[tone];
  const cy = y + 26 + SEAL_R;
  const cx = L.x + SEAL_R * 0.866;
  const col = L.x + SEAL_R * 1.732 + 26;
  const colW = L.x + L.w - col;
  const score = String(ch.score);
  const inside = sealInnerWidth(SEAL_R);
  const scoreSize = fitSize(score, 'mono', [64, 60, 56, 52, 48, 44, 40], inside);
  texts.push(text(score, cx, cy + scoreSize * 0.36, scoreSize, 'mono', color, inside, 'middle', CARD_COLORS.crypt));
  const headSize = fitSize(c.toBeat, 'display', [56, 52, 48, 44], colW);
  texts.push(text(c.toBeat, col, cy - 4, headSize, 'display', color, colW));
  const who = `${ch.name || c.anon} · ${c.stars(ch.stars, ch.starsTotal)}${ch.seal ? ` · ${c.sealed}` : ''}`;
  texts.push(text(who, col, cy + 44, CARD_MIN_FONT, 'body', ch.seal ? CARD_COLORS.rarity.unique : CARD_COLORS.ash, colW));
  const seal: CardSeal = { cx, cy, r: SEAL_R, color, tone, sealed: ch.seal, iconInside: false, icon: null };

  y = cy + SEAL_R + 62;
  const rows: Array<[string, string]> = [
    [c.cost, `US$ ${nf.format(ch.costUsd)}${c.perMonth}`],
    [c.p99, `${nf.format(ch.p99Ms)} ms`],
  ];
  rows.forEach(([label, value], i) => {
    const base = y + i * 58;
    const l = text(label, L.x, base, CARD_MIN_FONT, 'body', CARD_COLORS.ash, L.w);
    texts.push(l);
    texts.push(text(value, L.x + l.width + 14, base, 44, 'mono', CARD_COLORS.bone, L.w - l.width - 14));
  });

  const area = CARD_ZONES.constellation;
  const mid = area.x + area.w / 2;
  texts.push(text('?', mid, area.y + area.h / 2 + 40, 200, 'display', CARD_COLORS.arcane, area.w, 'middle'));
  const qSize = fitSize(c.question, 'display', [44, 40, 36, 34], area.w);
  texts.push(text(c.question, mid, area.y + area.h / 2 + 120, qSize, 'display', CARD_COLORS.bone, area.w, 'middle'));
  c.hidden.forEach((line, i) => texts.push(text(line, mid, area.y + area.h / 2 + 168 + i * 38, CARD_MIN_FONT, 'body', CARD_COLORS.ash, area.w, 'middle')));

  const foot = CARD_ZONES.footer;
  const brandText = text(BRAND_NAME, foot.x + foot.w, foot.y + 34, 34, 'display', CARD_COLORS.bone, foot.w - 48, 'end');
  texts.push(brandText);
  const brand = { x: foot.x + foot.w - brandText.width - 50, y: foot.y, size: 40 };

  return {
    width: CARD_WIDTH,
    height: CARD_HEIGHT,
    constellation: area,
    glyphs: [],
    links: [],
    hidden: 0,
    stars: starfieldFrom(`duel|${slug}|${duel.problemId}`),
    seal,
    brand,
    texts,
    stats: computeShareStats({ nodes: [], edges: [] }),
  };
}

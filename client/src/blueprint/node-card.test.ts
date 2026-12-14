import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ComponentNode } from '@sdq/shared';
import { cardLine, cardLineParts, createNodeCard, fitNodeLabels, type NodeCardHandle } from './node-card';
import { GAME_MINUTE_MS, SCALE_OUT_HOLD_MS, SCALE_OUT_STATIC_MS } from './game-scale-out';
import { setReduceMotion } from '../vfx/motion';

describe('linha compacta do cartão no toque', () => {
  it('vazão e latência em pedaços separados, latência sem rótulo para caber no cartão', () => {
    expect(cardLineParts({ inRps: 2500, outRps: 2500 }, 612)).toEqual({ rps: '2.500/s', latency: '612 ms' });
    expect(cardLineParts({ inRps: 1768, outRps: 1768 }, 2.04)).toEqual({ rps: '1.768/s', latency: '2.0 ms' });
  });

  it('fonte de tráfego mostra só a saída, sem latência', () => {
    expect(cardLineParts({ inRps: 0, outRps: 42000 }, 3, true)).toEqual({ rps: '42.000/s', latency: null });
    expect(cardLineParts(null, null)).toEqual({ rps: '—', latency: null });
  });

  it('a frase inteira (dica do cartão) mantém o rótulo da latência', () => {
    expect(cardLine({ inRps: 12800, outRps: 12800 }, 612)).toBe('12.800/s · lat. 612 ms');
  });
});

describe('nome no cartão (AD-128)', () => {
  const cb = { onSelect: () => undefined, onDragStart: () => undefined, onOutHandleDown: () => undefined, onReplicasChange: () => undefined };

  it('parênteses no fim viram subtítulo; leitor de tela e dica recebem o nome inteiro; o nó não muda', () => {
    const node: ComponentNode = { id: 'im', type: 'app_server', label: 'Instance Manager (por gateway)', position: { x: 0, y: 0 } };
    const card = createNodeCard(node, cb);
    const label = card.root.querySelector<HTMLElement>('.sdq-node__label')!;
    const sub = card.root.querySelector<HTMLElement>('.sdq-node__sub')!;
    expect(label.firstChild?.textContent).toBe('Instance Manager');
    expect(label.textContent).toBe('Instance Manager (por gateway)');
    expect(sub.hidden).toBe(false);
    expect(sub.textContent).toBe('por gateway');
    expect(sub.getAttribute('aria-hidden')).toBe('true');
    expect(card.root.querySelector('[role="tooltip"]')?.textContent).toBe('Instance Manager (por gateway)');
    expect(node.label).toBe('Instance Manager (por gateway)');
    card.sync({ ...node, label: 'Fila de login' });
    expect(label.textContent).toBe('Fila de login');
    expect(sub.hidden).toBe(true);
  });

  it('mede só quando a chave muda (texto, zoom, largura) e nunca fora da tela', () => {
    const card = createNodeCard({ id: 'a', type: 'app_server', label: 'API', position: { x: 0, y: 0 } }, cb);
    expect(fitNodeLabels([card])).toBe(false);
    document.body.append(card.root);
    Object.defineProperty(card.root, 'offsetWidth', { configurable: true, get: () => 212 });
    expect(fitNodeLabels([card])).toBe(true);
    expect(fitNodeLabels([card])).toBe(false);
    expect(fitNodeLabels([card], { force: true })).toBe(true);
    card.destroy();
  });

  it('subtítulo que passa 1 px (109 de 108) desce um degrau antes do "…", sem marcar corte', () => {
    const card = createNodeCard({ id: 'ms', type: 'app_server', label: 'Masters (ativo-ativo, 2 DCs)', position: { x: 0, y: 0 } }, cb);
    document.body.append(card.root);
    Object.defineProperty(card.root, 'offsetWidth', { configurable: true, get: () => 212 });
    const sub = card.root.querySelector<HTMLElement>('.sdq-node__sub')!;
    /* texto de 108,6 px no degrau padrão e 100 px no menor, numa caixa de 108 px */
    const textWidth = (): number => (sub.dataset.fit === 'small' ? 100 : 108.6);
    Object.defineProperty(sub, 'clientWidth', { configurable: true, get: () => 108 });
    Object.defineProperty(sub, 'scrollWidth', { configurable: true, get: () => Math.max(108, Math.round(textWidth())) });
    sub.getBoundingClientRect = () => ({ width: 108 }) as DOMRect;
    const proto = Range.prototype as Range & { getBoundingClientRect?: () => DOMRect };
    const original = proto.getBoundingClientRect;
    proto.getBoundingClientRect = function (this: Range) {
      return { width: this.startContainer === sub ? textWidth() : 0 } as DOMRect;
    };
    try {
      expect(fitNodeLabels([card])).toBe(true);
      expect(sub.dataset.fit).toBe('small');
      expect(card.root.hasAttribute('data-name-cut')).toBe(false);
    } finally {
      if (original) proto.getBoundingClientRect = original;
      else Reflect.deleteProperty(proto, 'getBoundingClientRect');
      card.destroy();
    }
  });
});

describe('degraus do nome (AD-128)', () => {
  /* cartão falso: `fits` diz em que degrau o nome cabe; `wordTooWide`: alguma palavra passa da linha sozinha */
  const fake = (fits: 'base' | 'small' | 'clip' | 'never', wordTooWide = false) => {
    const order = ['base', 'small', 'clip'] as const;
    const state = { fit: 'base' as (typeof order)[number], cut: false, ellipsis: false };
    const labelFit = {
      measured: null as string | null,
      key: () => 'k',
      apply: (f: (typeof order)[number]) => void (state.fit = f),
      applySub: () => undefined,
      subCut: () => false,
      overflows: () => fits === 'never' || order.indexOf(state.fit) < order.indexOf(fits as (typeof order)[number]),
      wordOverflows: () => wordTooWide,
      setEllipsis: (on: boolean) => void (state.ellipsis = on),
      setCut: (on: boolean) => void (state.cut = on),
    };
    return { card: { labelFit } as unknown as NodeCardHandle, state };
  };

  it('desce até o mínimo antes de cortar; se no mínimo coube, não há corte nem dica', () => {
    const a = fake('clip');
    fitNodeLabels([a.card]);
    expect(a.state).toEqual({ fit: 'clip', cut: false, ellipsis: false });
  });

  it('palavra que nem no mínimo cabe ganha reticências e a dica, em vez de quebrar no meio', () => {
    const a = fake('never', true);
    fitNodeLabels([a.card]);
    expect(a.state).toEqual({ fit: 'clip', cut: true, ellipsis: true });
  });

  it('nome longo de várias palavras que passa de 2 linhas: corte com a dica, sem virar uma linha só', () => {
    const a = fake('never', false);
    fitNodeLabels([a.card]);
    expect(a.state).toEqual({ fit: 'clip', cut: true, ellipsis: false });
  });
});

describe('Game Server depois de escalar (AD-167)', () => {
  const cb = { onSelect: () => undefined, onDragStart: () => undefined, onOutHandleDown: () => undefined, onReplicasChange: () => undefined };
  const gs: ComponentNode = { id: 'gs', type: 'game_server', label: 'Game Server', replicas: 2, position: { x: 0, y: 0 }, config: { kind: 'game_server', tickRate: 30, playersPerMatch: 10, vcpu: 4 } };
  const stats = (utilization: number) => ({ inRps: 1000, outRps: 1000, success: 1, utilization, source: false, refused: 0, failing: 0 });
  const box = (card: NodeCardHandle) => card.root.querySelector<HTMLElement>('[data-testid="game-scale-gs"]')!;
  const use = (card: NodeCardHandle, kind: 'old' | 'new') => Number(card.root.querySelector<HTMLElement>(`[data-testid="game-scale-${kind}-gs"]`)!.dataset.use);

  afterEach(() => {
    vi.useRealTimers();
    setReduceMotion(false);
    localStorage.clear();
  });

  it('2 → 4 réplicas a 75 %: antigas a 150 % e novas vazias no minuto 0, equilibra em 75 % no minuto 10 e some', () => {
    vi.useFakeTimers();
    setReduceMotion(false);
    const card = createNodeCard(gs, cb);
    expect(box(card).hidden).toBe(true);
    card.sync({ ...gs, replicas: 4 });
    card.setPressure('ok', 20, null, stats(0.75));
    expect(box(card).hidden).toBe(false);
    expect(box(card).dataset).toMatchObject({ phase: 'moving', minute: '0', from: '2', to: '4', balanceMinute: '10' });
    expect([use(card, 'old'), use(card, 'new')]).toEqual([150, 0]);
    vi.advanceTimersByTime(5 * GAME_MINUTE_MS);
    expect(box(card).dataset.minute).toBe('5');
    expect([use(card, 'old'), use(card, 'new')]).toEqual([113, 38]);
    vi.advanceTimersByTime(5 * GAME_MINUTE_MS);
    expect(box(card).dataset).toMatchObject({ phase: 'balanced', minute: '10' });
    expect([use(card, 'old'), use(card, 'new')]).toEqual([75, 75]);
    vi.advanceTimersByTime(SCALE_OUT_HOLD_MS + GAME_MINUTE_MS);
    expect(box(card).hidden).toBe(true);
    card.destroy();
  });

  it('movimento reduzido: quadro parado no minuto 0 com o minuto do equilíbrio no texto, sem relógio andando', () => {
    vi.useFakeTimers();
    setReduceMotion(true);
    const card = createNodeCard(gs, cb);
    card.setPressure('ok', 20, null, stats(0.5));
    card.sync({ ...gs, replicas: 3 });
    expect(box(card).dataset).toMatchObject({ phase: 'static', minute: '0', balanceMinute: '7' });
    expect([use(card, 'old'), use(card, 'new')]).toEqual([75, 0]);
    expect(box(card).textContent).toContain('min 7 de 20');
    vi.advanceTimersByTime(4000);
    expect(box(card).dataset.minute).toBe('0');
    vi.advanceTimersByTime(SCALE_OUT_STATIC_MS);
    expect(box(card).hidden).toBe(true);
    card.destroy();
  });

  it('diminuir réplicas ou outra peça não mostram o quadro', () => {
    const card = createNodeCard(gs, cb);
    card.setPressure('ok', 20, null, stats(0.5));
    card.sync({ ...gs, replicas: 1 });
    expect(box(card).hidden).toBe(true);
    const app = createNodeCard({ id: 'gs', type: 'app_server', label: 'API', replicas: 1, position: { x: 0, y: 0 } }, cb);
    app.setPressure('ok', 20, null, stats(0.5));
    app.sync({ id: 'gs', type: 'app_server', label: 'API', replicas: 3, position: { x: 0, y: 0 } });
    expect(box(app).hidden).toBe(true);
    card.destroy();
    app.destroy();
  });
});

import { beforeEach, describe, expect, it } from 'vitest';
import { evaluateSimulation, SANDBOX_PROBLEM_ID, type CanvasNote } from '@sdq/shared';
import { createSession, getNotes as getSessionNotes, getSession, resetSessionStore } from '../session/session-store';
import { buildDraft, loadDraft, saveDraft } from '../session/draft';
import { initGameState } from '../test-hook';
import { connectForTest, mountBlueprintCanvas, placeComponentForTest, type BlueprintCanvas } from './blueprint-canvas';
import { renderNoteMarkdown } from './note-markdown';
import { NOTE_MARKER_PX, postitTilt } from './notes-layer';

function pointer(type: string, init: { clientX?: number; clientY?: number; pointerId?: number; button?: number } = {}): Event {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'pointerType', { value: 'mouse' });
  Object.defineProperty(event, 'clientX', { value: init.clientX ?? 0 });
  Object.defineProperty(event, 'clientY', { value: init.clientY ?? 0 });
  Object.defineProperty(event, 'pointerId', { value: init.pointerId ?? 1 });
  Object.defineProperty(event, 'button', { value: init.button ?? 0 });
  return event;
}

function mount(): { host: HTMLElement; canvas: BlueprintCanvas } {
  const host = document.createElement('div');
  Object.defineProperty(host, 'getBoundingClientRect', {
    value: () => ({ left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600 }),
  });
  document.body.append(host);
  return { host, canvas: mountBlueprintCanvas(host) };
}

const noteEl = (host: HTMLElement, id: string): HTMLElement => host.querySelector(`[data-note-id="${id}"]`) as HTMLElement;
const pos = (el: HTMLElement): { x: number; y: number } => ({ x: Number.parseFloat(el.style.left), y: Number.parseFloat(el.style.top) });

function write(host: HTMLElement, text: string): void {
  const area = host.querySelector<HTMLTextAreaElement>('[data-testid="canvas-note-editor"]')!;
  area.value = text;
  host.querySelector<HTMLButtonElement>('[data-testid="canvas-note-save"]')!.click();
}

describe('canvas notes (AD-126)', () => {
  beforeEach(() => {
    resetSessionStore();
    initGameState();
    createSession('url-shortener', 'study');
    document.body.innerHTML = '';
  });

  it('the tool pins a note to the selected piece, and the note follows the piece when it moves', () => {
    const { host, canvas } = mount();
    const id = placeComponentForTest(canvas, 'app_server', { x: 100, y: 100 });
    canvas.selectNode?.(id);
    canvas.startNote?.();
    write(host, 'cache **aqui**');
    const [note] = canvas.getNotes!();
    expect(note).toMatchObject({ anchor: { kind: 'node', id }, text: 'cache **aqui**' });
    const el = noteEl(host, note!.id);
    expect(el.querySelector('strong')!.textContent).toBe('aqui');
    const before = pos(el);
    const card = host.querySelector(`[data-testid="blueprint-node-${id}"]`) as HTMLElement;
    card.setPointerCapture = () => undefined;
    card.dispatchEvent(pointer('pointerdown', { clientX: 150, clientY: 150 }));
    window.dispatchEvent(pointer('pointermove', { clientX: 250, clientY: 210 }));
    window.dispatchEvent(pointer('pointerup', { clientX: 250, clientY: 210 }));
    const after = pos(el);
    expect(after.x - before.x).toBeCloseTo(100, 0);
    expect(after.y - before.y).toBeCloseTo(60, 0);
    expect(getSessionNotes()).toHaveLength(1);
    expect(window.__GAME_STATE__.notes).toHaveLength(1);
    canvas.destroy();
  });

  it('without a selection the tool waits for a click and drops a free note there; empty notes vanish', () => {
    const { host, canvas } = mount();
    canvas.startNote?.();
    expect(host.classList.contains('sdq-blueprint--placing-note')).toBe(true);
    host.dispatchEvent(pointer('pointerdown', { clientX: 300, clientY: 200 }));
    expect(canvas.getNotes!()[0]?.anchor.kind).toBe('free');
    host.querySelector<HTMLButtonElement>('[data-testid="canvas-note-cancel"]')!.click();
    expect(canvas.getNotes!()).toHaveLength(0);
    expect(canvas.undo()).toBe(false);
    canvas.startNote?.();
    host.dispatchEvent(pointer('pointerdown', { clientX: 300, clientY: 200 }));
    write(host, 'solta');
    expect(canvas.getNotes!()[0]).toMatchObject({ anchor: { kind: 'free' }, text: 'solta' });
    canvas.destroy();
  });

  it('a note on a connection sits at its midpoint; dragging a note pins its offset', () => {
    const { host, canvas } = mount();
    const a = placeComponentForTest(canvas, 'client_web', { x: 0, y: 0 });
    const b = placeComponentForTest(canvas, 'app_server', { x: 400, y: 0 });
    connectForTest(canvas, a, b);
    const edgeId = canvas.getGraph().edges[0]!.id;
    canvas.addNote?.({ kind: 'edge', id: edgeId });
    write(host, 'na conexão');
    const edgeNote = canvas.getNotes!()[0]!;
    const el = noteEl(host, edgeNote.id);
    expect(pos(el).x + 130).toBeCloseTo((100 + 500) / 2, 0);
    canvas.addNote?.({ kind: 'node', id: b });
    write(host, 'na peça');
    const nodeNote = canvas.getNotes!()[1]!;
    const nel = noteEl(host, nodeNote.id);
    const start = pos(nel);
    nel.dispatchEvent(pointer('pointerdown', { clientX: 10, clientY: 10, pointerId: 7 }));
    window.dispatchEvent(pointer('pointermove', { clientX: 40, clientY: 70, pointerId: 7 }));
    window.dispatchEvent(pointer('pointerup', { clientX: 40, clientY: 70, pointerId: 7 }));
    expect(pos(nel)).toEqual({ x: start.x + 30, y: start.y + 60 });
    const moved = canvas.getNotes!()[1]!;
    expect(moved.anchor).toMatchObject({ kind: 'node', id: b });
    expect(moved.anchor.kind === 'node' && moved.anchor.dx !== undefined).toBe(true);
    canvas.destroy();
  });

  it('with the Note tool on, clicking a connection pins the note on it, without the intent popover', () => {
    const { host, canvas } = mount();
    const a = placeComponentForTest(canvas, 'client_web', { x: 0, y: 0 });
    const b = placeComponentForTest(canvas, 'app_server', { x: 400, y: 0 });
    connectForTest(canvas, a, b);
    const edgeId = canvas.getGraph().edges[0]!.id;
    canvas.startNote?.();
    expect(host.classList.contains('sdq-blueprint--placing-note')).toBe(true);
    const edgeEl = host.querySelector(`[data-edge-id="${edgeId}"]`)!;
    edgeEl.dispatchEvent(pointer('pointerdown', { clientX: 250, clientY: 50 }));
    expect(canvas.getNotes!()[0]?.anchor).toMatchObject({ kind: 'edge', id: edgeId });
    expect(host.classList.contains('sdq-blueprint--placing-note')).toBe(false);
    const intent = document.querySelector<HTMLElement>('[data-testid="connection-intent"]');
    expect(intent?.hidden ?? true).toBe(true);
    expect(host.querySelector('[data-testid="canvas-note-editor"]')).toBeTruthy();
    canvas.destroy();
  });

  it('several notes on one connection fan out, and a new one off screen brings the camera to it before the editor gets focus', () => {
    const { host, canvas } = mount();
    const a = placeComponentForTest(canvas, 'client_web', { x: 0, y: 0 });
    const b = placeComponentForTest(canvas, 'app_server', { x: 400, y: 0 });
    connectForTest(canvas, a, b);
    const edgeId = canvas.getGraph().edges[0]!.id;
    const world = host.querySelector<HTMLElement>('[data-testid="blueprint-world"]')!;
    const onScreen = (el: HTMLElement): boolean => {
      const m = /translate\((-?[\d.]+)px, (-?[\d.]+)px\) scale\(([\d.]+)\)/.exec(world.style.transform)!;
      const [panX, panY, scale] = [Number(m[1]), Number(m[2]), Number(m[3])];
      const p = pos(el);
      const left = panX + p.x * scale;
      const top = panY + p.y * scale;
      return left >= 0 && top >= 0 && left + 260 * scale <= 800 && top + 180 * scale <= 600;
    };
    const ys: number[] = [];
    for (let i = 1; i <= 5; i += 1) {
      canvas.addNote?.({ kind: 'edge', id: edgeId });
      const id = canvas.getNotes!().at(-1)!.id;
      const el = noteEl(host, id);
      expect(onScreen(el), `nota ${i}`).toBe(true);
      expect(document.activeElement).toBe(el.querySelector('textarea'));
      write(host, `nota ${i}`);
      ys.push(pos(noteEl(host, id)).y);
    }
    /* a segunda vai para o outro lado da seta */
    expect(ys[1]!).toBeLessThan(ys[0]!);
    canvas.destroy();
  });

  it('undo and redo cover creating, editing, moving and deleting notes', () => {
    const { host, canvas } = mount();
    const id = placeComponentForTest(canvas, 'app_server', { x: 100, y: 100 });
    canvas.resetHistory();
    canvas.addNote?.({ kind: 'node', id });
    write(host, 'um');
    const noteId = canvas.getNotes!()[0]!.id;
    noteEl(host, noteId).dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    write(host, 'dois');
    expect(canvas.getNotes!()[0]!.text).toBe('dois');
    noteEl(host, noteId).querySelector<HTMLButtonElement>('[data-testid="canvas-note-delete"]')!.click();
    expect(canvas.getNotes!()).toHaveLength(0);
    expect(canvas.undo()).toBe(true);
    expect(canvas.getNotes!()[0]!.text).toBe('dois');
    expect(host.querySelectorAll('[data-testid="canvas-note"]')).toHaveLength(1);
    expect(canvas.undo()).toBe(true);
    expect(canvas.getNotes!()[0]!.text).toBe('um');
    expect(canvas.undo()).toBe(true);
    expect(canvas.getNotes!()).toHaveLength(0);
    expect(getSessionNotes()).toHaveLength(0);
    expect(canvas.redo()).toBe(true);
    expect(canvas.getNotes!()[0]!.text).toBe('um');
    expect(getSessionNotes()[0]!.text).toBe('um');
    canvas.destroy();
  });

  it('deleting a piece keeps its notes as free notes where they were (and undo pins them back)', () => {
    const { host, canvas } = mount();
    const id = placeComponentForTest(canvas, 'app_server', { x: 100, y: 100 });
    canvas.addNote?.({ kind: 'node', id });
    write(host, 'fica');
    canvas.deleteNode?.(id);
    expect(canvas.getNotes!()[0]!.anchor).toEqual({ kind: 'free', x: 320, y: 100 });
    canvas.undo();
    expect(canvas.getNotes!()[0]!.anchor).toEqual({ kind: 'node', id });
    canvas.destroy();
  });

  it('locked: notes become numbered markers that report clicks', () => {
    const { host, canvas } = mount();
    const id = placeComponentForTest(canvas, 'app_server', { x: 100, y: 100 });
    const notes: CanvasNote[] = [
      { id: 'x', anchor: { kind: 'free' }, text: 'um' },
      { id: 'y', anchor: { kind: 'node', id }, text: 'dois' },
    ];
    canvas.setLocked?.(true);
    canvas.setNotes?.(notes, { persist: false });
    expect(getSessionNotes()).toHaveLength(0);
    const markers = [...host.querySelectorAll<HTMLButtonElement>('[data-testid="note-marker"]')];
    expect(markers.map((m) => m.textContent)).toEqual(['1', '2']);
    expect(host.querySelector('[data-testid="canvas-note"]')).toBeNull();
    const seen: string[] = [];
    canvas.onNoteMarker?.((noteId) => seen.push(noteId));
    markers[1]!.click();
    expect(seen).toEqual(['y']);
    expect(pos(markers[0]!).x).toBeLessThan(100);
    canvas.setActiveNote?.('y');
    expect(markers[1]!.getAttribute('aria-current')).toBe('true');
    canvas.destroy();
  });

  it('locked markers and card numbers are post-its (AD-136): paper with a folded corner, tilt ±3° fixed by id, 46 px target', () => {
    const { host, canvas } = mount();
    const id = placeComponentForTest(canvas, 'app_server', { x: 100, y: 100 });
    const notes: CanvasNote[] = [
      { id: 'note-alpha', anchor: { kind: 'free' }, text: 'um' },
      { id: 'note-beta', anchor: { kind: 'node', id }, text: 'dois' },
      { id: 'note-gamma', anchor: { kind: 'free', x: 10, y: 10 }, text: 'três' },
    ];
    canvas.setNotes?.(notes, { persist: false });
    const nums = [...host.querySelectorAll<HTMLElement>('.sdq-note__num')];
    expect(nums).toHaveLength(3);
    for (const n of nums) expect(n.classList.contains('sdq-postit')).toBe(true);
    canvas.setLocked?.(true);
    const tilts = (): string[] =>
      [...host.querySelectorAll<HTMLElement>('[data-testid="note-marker"]')].map((m) => {
        const paper = m.querySelector<HTMLElement>('.sdq-postit');
        expect(paper, 'marcador sem papel de post-it').not.toBeNull();
        return paper!.style.getPropertyValue('--sdq-postit-tilt');
      });
    const first = tilts();
    expect(first.map((v) => Number.parseFloat(v))).toEqual(notes.map((n) => postitTilt(n.id)));
    for (const v of first) {
      expect(v).toMatch(/^-?\d+deg$/);
      expect(Math.abs(Number.parseFloat(v))).toBeLessThanOrEqual(3);
    }
    canvas.setLocked?.(false);
    canvas.setLocked?.(true);
    expect(tilts()).toEqual(first);
    expect(NOTE_MARKER_PX).toBeGreaterThanOrEqual(44);
    const css = document.getElementById('sdq-notes-layer-styles')!.textContent!;
    expect(css).toMatch(/\.sdq-postit[^{]*\{[^}]*clip-path: polygon/);
    expect(css).toMatch(/\.sdq-note-marker:focus-visible \{ outline: 2px solid/);
    expect(css).toMatch(/prefers-reduced-motion: reduce[\s\S]*\.sdq-note-marker \.sdq-postit \{ transition: none; \}/);
    expect(css).not.toMatch(/\.sdq-note-marker span \{[^}]*border-radius: 50%/);
    canvas.destroy();
  });

  it('AD-137: com o vão pequeno na tela o post-it vira ponto no canto de cima à direita da peça; com zoom ele volta (com histerese)', () => {
    const { host, canvas } = mount();
    const a = placeComponentForTest(canvas, 'app_server', { x: 100, y: 100 });
    const b = placeComponentForTest(canvas, 'sql_db', { x: 340, y: 100 });
    const boxOf = (id: string) => {
      const el = host.querySelector<HTMLElement>(`[data-node-id="${id}"]`)!;
      return { x: Number.parseFloat(el.style.left), y: Number.parseFloat(el.style.top), w: el.offsetWidth || 200 };
    };
    const gap = Math.abs(boxOf(b).x - boxOf(a).x) - 200;
    canvas.setLocked?.(true);
    canvas.setNotes?.([{ id: 'n1', anchor: { kind: 'node', id: a }, text: 'um' }, { id: 'n2', anchor: { kind: 'free', x: 10, y: 400 }, text: 'dois' }], { persist: false });
    const markers = () => [...host.querySelectorAll<HTMLButtonElement>('[data-testid="note-marker"]')];
    const dots = () => markers().map((m) => m.classList.contains('sdq-note-marker--dot'));
    const zoomTo = (gapPx: number) => canvas.zoomAt?.(gapPx / gap, 0, 0);
    zoomTo(30);
    expect(dots()).toEqual([true, true]);
    const m = markers()[0]!;
    expect(m.querySelector('.sdq-note-dot')).not.toBeNull();
    expect(m.textContent).toBe('1');
    expect(pos(m).x).toBeGreaterThan(boxOf(a).x + 200);
    expect(pos(m).y).toBeLessThan(boxOf(a).y);
    expect(m.tabIndex).toBe(0);
    zoomTo(46);
    expect(dots()).toEqual([true, true]);
    zoomTo(55);
    expect(dots()).toEqual([false, false]);
    expect(pos(markers()[0]!).x).toBeLessThan(boxOf(a).x + 200);
    zoomTo(46);
    expect(dots()).toEqual([false, false]);
    zoomTo(38);
    expect(dots()).toEqual([true, true]);
    const order: string[] = [];
    canvas.onNoteMarker?.((id) => order.push(id));
    for (const el of markers()) el.click();
    expect(order).toEqual(['n1', 'n2']);
    const css = document.getElementById('sdq-notes-layer-styles')!.textContent!;
    expect(css).toMatch(/prefers-reduced-motion: reduce[\s\S]*\.sdq-note-dot \{ transition: none; \}/);
    expect(css).toMatch(/\.sdq-note-marker--dot \{ z-index: 1;/);
    canvas.destroy();
  });

  it('postitTilt is deterministic and stays within ±3°', () => {
    const ids = Array.from({ length: 200 }, (_, i) => `n-${i}`);
    const seen = new Set(ids.map(postitTilt));
    for (const v of seen) expect(Math.abs(v)).toBeLessThanOrEqual(3);
    expect(seen.size).toBeGreaterThan(3);
    expect(postitTilt('abc')).toBe(postitTilt('abc'));
  });

  it('notes never touch the graph: the simulation is the same with and without them, and the draft keeps them', () => {
    resetSessionStore();
    createSession(SANDBOX_PROBLEM_ID, 'sandbox');
    const { host, canvas } = mount();
    const a = placeComponentForTest(canvas, 'client_web', { x: 0, y: 0 });
    const b = placeComponentForTest(canvas, 'app_server', { x: 300, y: 0 });
    connectForTest(canvas, a, b);
    const before = structuredClone(canvas.getGraph());
    canvas.addNote?.({ kind: 'node', id: b });
    write(host, 'sem efeito');
    canvas.addNote?.({ kind: 'free', x: 10, y: 10 });
    write(host, 'nada');
    expect(canvas.getGraph()).toEqual(before);
    expect(evaluateSimulation(canvas.getGraph())).toEqual(evaluateSimulation(before));
    const draft = buildDraft(getSession()!);
    expect(draft?.notes?.map((n) => n.text)).toEqual(['sem efeito', 'nada']);
    expect(JSON.stringify(draft?.graph)).not.toContain('sem efeito');
    const storage = new Map<string, string>();
    const fake = { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => storage.set(k, v), removeItem: (k: string) => storage.delete(k) } as unknown as Storage;
    saveDraft(draft!, fake);
    expect(loadDraft(fake)?.notes?.map((n) => n.text)).toEqual(['sem efeito', 'nada']);
    canvas.destroy();
  });
});

describe('nota ao clicar numa peça (AD-168)', () => {
  beforeEach(() => {
    resetSessionStore();
    initGameState();
    createSession('url-shortener', 'study');
    document.body.innerHTML = '';
  });

  const click = (host: HTMLElement, id: string): void => {
    const card = host.querySelector(`[data-testid="blueprint-node-${id}"]`) as HTMLElement;
    card.setPointerCapture = () => undefined;
    card.dispatchEvent(pointer('pointerdown', { clientX: 150, clientY: 150 }));
    window.dispatchEvent(pointer('pointerup', { clientX: 150, clientY: 150 }));
  };

  it('com a ferramenta Nota ativa, clicar na peça prende a nota nela; clicar de novo abre a mesma, não cria outra', () => {
    const { host, canvas } = mount();
    const id = placeComponentForTest(canvas, 'app_server', { x: 100, y: 100 });
    canvas.startNote?.();
    click(host, id);
    expect(host.classList.contains('sdq-blueprint--placing-note')).toBe(false);
    write(host, 'por que esta peça');
    expect(canvas.getNotes!()).toMatchObject([{ anchor: { kind: 'node', id }, text: 'por que esta peça' }]);
    canvas.selectNode?.(id);
    canvas.startNote?.();
    expect(host.querySelector('[data-testid="canvas-note-editor"]')).not.toBeNull();
    expect(canvas.getNotes!()).toHaveLength(1);
    host.querySelector<HTMLButtonElement>('[data-testid="canvas-note-cancel"]')!.click();
    canvas.selectNode?.(null);
    canvas.startNote?.();
    expect(host.classList.contains('sdq-blueprint--placing-note')).toBe(true);
    click(host, id);
    expect(canvas.getNotes!()).toHaveLength(1);
    expect(host.querySelector<HTMLTextAreaElement>('[data-testid="canvas-note-editor"]')!.value).toBe('por que esta peça');
    canvas.destroy();
  });

  it('clique comum (sem a ferramenta) só seleciona: nenhuma nota nasce', () => {
    const { host, canvas } = mount();
    const id = placeComponentForTest(canvas, 'app_server', { x: 100, y: 100 });
    click(host, id);
    expect(canvas.getNotes!()).toHaveLength(0);
    expect(host.querySelector('[data-testid="canvas-note-editor"]')).toBeNull();
    canvas.destroy();
  });

  it('no link só-leitura, clicar na peça com nota avisa o leitor com a nota dela; peça sem nota, não', () => {
    const { host, canvas } = mount();
    const a = placeComponentForTest(canvas, 'app_server', { x: 100, y: 100 });
    const b = placeComponentForTest(canvas, 'sql_db', { x: 500, y: 100 });
    canvas.setLocked?.(true);
    canvas.setNotes?.([{ id: 'na', anchor: { kind: 'node', id: a }, text: 'nota da API' }], { persist: false });
    const seen: string[] = [];
    canvas.onNoteMarker?.((noteId) => seen.push(noteId));
    click(host, b);
    expect(seen).toEqual([]);
    click(host, a);
    expect(seen).toEqual(['na']);
    canvas.destroy();
  });
});

describe('note markdown in the DOM', () => {
  it('builds elements with textContent: no HTML from the text, links only http(s) with noopener', () => {
    const frag = renderNoteMarkdown('<img src=x onerror=alert(1)> **b** [ok](https://a.dev) [no](javascript:alert(1))\n- item');
    const div = document.createElement('div');
    div.append(frag);
    expect(div.querySelector('img')).toBeNull();
    expect(div.textContent).toContain('<img src=x onerror=alert(1)>');
    const links = div.querySelectorAll('a');
    expect(links).toHaveLength(1);
    expect(links[0]!.getAttribute('href')).toBe('https://a.dev/');
    expect(links[0]!.rel).toBe('noopener noreferrer');
    expect(div.querySelector('li')!.textContent).toBe('item');
  });
});

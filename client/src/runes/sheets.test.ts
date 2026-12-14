import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { getComponentsForTier, mentionsRealBrand } from '@sdq/shared';
import { runeBlurb } from './blurbs';
import { RUNE_IDS, runeFile, runePageOf, runePath, type RuneLocale } from './ids';
import { applyRunesTemplate, renderRunesBody, renderSheet, renderSitemap, type RuneSheets } from './render';
import { SHEETS_EN } from './sheets/en';
import { SHEETS_PT } from './sheets/pt';

const BOOKS: Record<RuneLocale, RuneSheets> = { 'pt-BR': SHEETS_PT, en: SHEETS_EN };
const LOCALES: RuneLocale[] = ['pt-BR', 'en'];
const doc = (html: string) => new DOMParser().parseFromString(html, 'text/html');
const vercel = JSON.parse(readFileSync(resolve(__dirname, '../../../vercel.json'), 'utf8')) as { rewrites: Array<{ source: string; destination: string }> };
const template = readFileSync(resolve(__dirname, '../../runas.html'), 'utf8');

describe('fichas das runas (AD-100)', () => {
  it('o catálogo inteiro tem runa na lista, sem faltar nem sobrar', () => {
    expect([...RUNE_IDS].sort()).toEqual(getComponentsForTier(2).map((m) => m.type).sort());
  });

  for (const locale of LOCALES) {
    it(`toda runa tem ficha completa em ${locale}`, () => {
      const book = BOOKS[locale];
      expect(Object.keys(book).sort()).toEqual([...RUNE_IDS].sort());
      for (const id of RUNE_IDS) {
        const s = book[id];
        expect(s.what.length, `${id}.what`).toBeGreaterThan(20);
        expect(s.what.split(/[.!?](\s|$)/).filter((x) => x && x.trim()).length, `${id}.what é uma frase`).toBeLessThanOrEqual(2);
        expect(s.problem.length, `${id}.problem`).toBeGreaterThan(60);
        expect(s.how.length, `${id}.how`).toBeGreaterThanOrEqual(3);
        expect(s.when.length, `${id}.when`).toBeGreaterThanOrEqual(1);
        expect(s.whenNot.length, `${id}.whenNot`).toBeGreaterThanOrEqual(1);
        expect(s.cost.length, `${id}.cost`).toBeGreaterThan(20);
        expect(s.mistake.length, `${id}.mistake`).toBeGreaterThan(40);
        expect(s.example.length, `${id}.example`).toBeGreaterThan(40);
        expect(s.game.length, `${id}.game`).toBeGreaterThanOrEqual(2);
        const labels = s.diagram.cols.flat();
        expect(labels, `${id}.diagram.hi`).toContain(s.diagram.hi);
        for (const e of s.diagram.edges ?? []) expect(labels, `${id} aresta ${e.from}→${e.to}`).toEqual(expect.arrayContaining([e.from, e.to]));
        const text = [s.what, s.problem, ...s.how, ...s.when, ...s.whenNot, s.cost, s.mistake, s.example, ...s.game, ...(s.versus ?? []).flatMap((v) => [v.title, v.body])].join(' ');
        expect(mentionsRealBrand(text), `${id} cita marca`).toBe(false);
        const blurb = runeBlurb(id, locale);
        expect(mentionsRealBrand(`${blurb.description} ${blurb.whenToUse}`), `${id} resumo cita marca`).toBe(false);
      }
    });

    it(`nenhum número do motor fica sem preencher (${locale})`, () => {
      for (const id of RUNE_IDS) {
        const html = renderSheet(id, BOOKS[locale][id], locale, { level: 1 });
        expect(html.match(/\{[a-zA-Z0-9]+\}/g), id).toBeNull();
      }
    });
  }

  it('PT e EN têm a mesma estrutura (passos, quando usar, termos, "não confunda")', () => {
    for (const id of RUNE_IDS) {
      const pt = SHEETS_PT[id];
      const en = SHEETS_EN[id];
      expect([en.how.length, en.when.length, en.whenNot.length, en.game.length, en.versus?.length ?? 0, en.terms?.length ?? 0, en.diagram.cols.flat().length], id).toEqual([
        pt.how.length, pt.when.length, pt.whenNot.length, pt.game.length, pt.versus?.length ?? 0, pt.terms?.length ?? 0, pt.diagram.cols.flat().length,
      ]);
    }
  });

  it('WAF explica onde fica e a diferença pro rate limiter; Pub/Sub, a diferença pra fila e pro event log', () => {
    const waf = doc(renderSheet('waf', SHEETS_PT.waf, 'pt-BR', { level: 1 })).body.textContent!;
    expect(waf).toMatch(/rate limiter/i);
    expect(waf).toMatch(/borda/);
    const pub = doc(renderSheet('pub_sub', SHEETS_PT.pub_sub, 'pt-BR', { level: 1 })).body.textContent!;
    expect(pub).toMatch(/fila/);
    expect(pub).toMatch(/event log/i);
    expect(pub).toMatch(/min\(consumidores, partições\)/);
    expect(SHEETS_EN.waf.versus?.[0]?.title).toMatch(/rate limiter/i);
  });

  it('"No jogo" usa os números do motor: instância = vCPU × 1000 ÷ ms, cache por memória, worker por Little', () => {
    const app = doc(renderSheet('app_server', SHEETS_PT.app_server, 'pt-BR', { level: 1 })).body.textContent!;
    expect(app).toContain('4 vCPUs dão 2.000/s');
    const cache = doc(renderSheet('cache_redis', SHEETS_EN.cache_redis, 'en', { level: 1 })).body.textContent!;
    expect(cache).toContain('4 GB 81.8%');
    const worker = doc(renderSheet('worker', SHEETS_PT.worker, 'pt-BR', { level: 1 })).body.textContent!;
    expect(worker).toContain('100 jobs por segundo');
    const lb = doc(renderSheet('load_balancer', SHEETS_PT.load_balancer, 'pt-BR', { level: 1 })).body.textContent!;
    expect(lb).toMatch(/não cria capacidade/);
  });

  it('cada página tem rota, título, descrição, canonical e hreflang', () => {
    for (const locale of LOCALES) {
      for (const id of [null, ...RUNE_IDS]) {
        const html = applyRunesTemplate(template, { id, locale }, BOOKS[locale]);
        const d = doc(html);
        expect(d.documentElement.lang).toBe(locale);
        expect(d.title).toMatch(/Systems Grimoire/);
        expect(d.querySelector('meta[name="description"]')?.getAttribute('content')?.length).toBeGreaterThan(40);
        expect(d.querySelectorAll('link[rel="alternate"]').length).toBe(2);
        expect(d.querySelectorAll('h1').length).toBe(1);
        if (id) {
          expect(d.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(`https://systems-grimoire.vercel.app${runePath(id, locale)}`);
          expect(runePageOf(runePath(id, locale))).toEqual({ id, locale });
        }
      }
    }
    expect(runePageOf('/runas/nao-existe')).toBeNull();
    expect(runePageOf('/runas')).toEqual({ id: null, locale: 'pt-BR' });
    expect(runeFile('waf', 'en')).toBe('en/runes/waf.html');
  });

  it('vercel.json reescreve /runas e /en/runes para os arquivos gerados', () => {
    const rule = (src: string) => vercel.rewrites.find((r) => r.source === src)?.destination;
    expect(rule('/runas')).toBe('/runas.html');
    expect(rule('/runas/:id')).toBe('/runas/:id.html');
    expect(rule('/en/runes')).toBe('/en/runes.html');
    expect(rule('/en/runes/:id')).toBe('/en/runes/:id.html');
  });

  it('o índice lista todas as runas por escola e o sitemap tem todas as páginas', () => {
    const d = doc(renderRunesBody({ id: null, locale: 'pt-BR' }, SHEETS_PT));
    expect([...d.querySelectorAll('.rn-card')].map((c) => (c as HTMLElement).dataset.rune)).toEqual([...RUNE_IDS]);
    expect(d.querySelectorAll('.rn-school').length).toBe(8);
    const map = renderSitemap();
    for (const id of RUNE_IDS) expect(map).toContain(`/en/runes/${id}<`);
  });

  it('links de "Combina com" apontam para runas que existem', () => {
    const d = doc(renderSheet('pub_sub', SHEETS_PT.pub_sub, 'pt-BR', { level: 1 }));
    const ids = [...d.querySelectorAll<HTMLAnchorElement>('a[data-rune]')].map((a) => a.dataset.rune);
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) expect(RUNE_IDS).toContain(id);
  });
});

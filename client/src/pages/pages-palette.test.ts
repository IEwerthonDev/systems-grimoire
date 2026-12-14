import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { PALETTE_IDS, PALETTES } from '../theme/palettes';
import { renderPageBody } from './render';
import { renderRunesBody } from '../runes/render';
import { SHEETS_PT } from '../runes/sheets/pt';
import { SHEETS_EN } from '../runes/sheets/en';

/** AD-148: Termos, Privacidade, Status, 404 e Runas têm o botão da paleta no topo, depois da troca de idioma. */
const ROOT = path.resolve(__dirname, '../..');
const LIGHT = PALETTE_IDS.filter((id) => PALETTES[id].scheme === 'light').sort();
const listed = (rule: string): string[] => [...rule.matchAll(/data-palette='([a-z]+)'/g)].map((m) => m[1]!).sort();

function topNav(html: string): HTMLElement {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  return doc.querySelector<HTMLElement>('.pg-top__nav')!;
}

describe('páginas estáticas com o botão da paleta (AD-148)', () => {
  for (const id of ['terms', 'privacy', 'status', 'notFound'] as const) {
    it(`${id}: botão logo depois do idioma, com rótulo em PT e EN`, () => {
      for (const [locale, label] of [['pt-BR', 'Trocar a paleta de cores'], ['en', 'Change the color palette']] as const) {
        const nav = topNav(renderPageBody(id, locale));
        const btn = nav.lastElementChild!;
        expect(btn.matches('button[data-palette-open]')).toBe(true);
        expect(btn.previousElementSibling!.classList.contains('pg-top__lang')).toBe(true);
        expect(btn.getAttribute('aria-label')).toBe(label);
      }
    });
  }

  it('runas: índice e ficha, PT e EN', () => {
    for (const [locale, sheets, label] of [['pt-BR', SHEETS_PT, 'Trocar a paleta de cores'], ['en', SHEETS_EN, 'Change the color palette']] as const) {
      for (const id of [null, 'pub_sub'] as const) {
        const btn = topNav(renderRunesBody({ id, locale }, sheets)).lastElementChild!;
        expect(btn.matches('button[data-palette-open]')).toBe(true);
        expect(btn.getAttribute('aria-label')).toBe(label);
      }
    }
  });

  it('as páginas aplicam a paleta gravada antes do primeiro paint (route-guard.js)', () => {
    for (const file of ['termos.html', 'privacidade.html', 'status.html', '404.html', 'runas.html']) {
      expect(readFileSync(path.join(ROOT, file), 'utf8'), file).toContain('<script src="/route-guard.js"></script>');
    }
  });

  it('nas paletas claras o logo das páginas usa o nome em tinta escura em qualquer largura', () => {
    const css = readFileSync(path.join(ROOT, 'src/pages/pages.css'), 'utf8');
    const rule = /:root:is\(([^)]*\])\)\s*\.pg-brand img\[src='\/brand\/logo-horizontal-compacto.svg'\] \{\s*content: url\('\/brand\/logo-horizontal-compacto-claro.svg'\);/.exec(css);
    expect(rule).not.toBeNull();
    expect(listed(rule![1]!)).toEqual(LIGHT);
  });
});

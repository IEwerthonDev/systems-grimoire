import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { contrastRatio } from '../theme/color-math';
import { PALETTE_IDS, PALETTES } from '../theme/palettes';

/** AD-148: a landing segue a paleta. O fundo mais escuro (--g-void) só escurece paleta escura. */
const css = readFileSync(path.resolve(__dirname, 'landing.css'), 'utf8');
const globalCss = readFileSync(path.resolve(__dirname, '../theme/global.css'), 'utf8');
const LIGHT = PALETTE_IDS.filter((id) => PALETTES[id].scheme === 'light').sort();
const listed = (rule: string): string[] => [...rule.matchAll(/data-palette='([a-z]+)'/g)].map((m) => m[1]!).sort();

describe('landing segue a paleta (AD-148)', () => {
  it('a lista de paletas claras do landing.css é a de palettes.ts', () => {
    const rule = /:root:is\(([^)]*\])\) #landing \{\s*--g-void: var\(--g-abyss\);/.exec(css);
    expect(rule).not.toBeNull();
    expect(listed(rule![1]!)).toEqual(LIGHT);
  });

  it('nas paletas claras o logo usa a versão com o nome em tinta escura', () => {
    const rule = /:root:is\(([^)]*\])\)\s*img\[src='\/brand\/logo-horizontal-compacto.svg'\] \{\s*content: url\('\/brand\/logo-horizontal-compacto-claro.svg'\);/.exec(globalCss);
    expect(rule).not.toBeNull();
    expect(listed(rule![1]!)).toEqual(LIGHT);
  });

  it('no celular, nas paletas claras o selo (desenhado para fundo escuro) fica num disco de tinta e não some no papel', () => {
    const rule = /@media \(max-width: 640px\) \{\s*:root:is\(([^)]*\])\) #landing \.lp-brand picture \{([^}]*)\}/.exec(css);
    expect(rule).not.toBeNull();
    expect(listed(rule![1]!)).toEqual(LIGHT);
    expect(rule![2]).toMatch(/background: var\(--g-parchment\);/);
    expect(rule![2]).toMatch(/border-radius: 50%;/);
    for (const id of LIGHT) {
      const c = PALETTES[id].colors;
      /* o disco contra o fundo da landing (--g-void = abismo nas claras) e o lilás claro do selo (#a96fe0) contra o disco */
      expect(contrastRatio(c.parchment, c.abyss), id).toBeGreaterThanOrEqual(3);
      expect(contrastRatio('#a96fe0', c.parchment), id).toBeGreaterThanOrEqual(3);
    }
  });

  it('nenhuma cor fixa: tudo sai de var(--g-…)', () => {
    expect(css.match(/#[0-9a-f]{3,8}\b/gi) ?? []).toEqual([]);
    expect(css.match(/rgba?\(/g) ?? []).toEqual([]);
  });
});

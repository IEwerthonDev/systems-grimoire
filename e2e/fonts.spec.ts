import { expect, test, type Page } from '@playwright/test';

/** ≤ ≥ ≈ saem das fontes do jogo, não do fallback: com o glifo na fonte, a largura não muda com o fallback da pilha. */
const FACES = [
  { family: 'Alegreya Sans', weight: 400, style: 'normal' },
  { family: 'Alegreya Sans', weight: 400, style: 'italic' },
  { family: 'Alegreya Sans', weight: 500, style: 'normal' },
  { family: 'Alegreya Sans', weight: 700, style: 'normal' },
  { family: 'Grenze Gotisch', weight: 700, style: 'normal' },
  { family: 'JetBrains Mono', weight: 400, style: 'normal' },
];

async function fallbackGlyphs(page: Page, faces: typeof FACES): Promise<string[]> {
  return page.evaluate(async (list) => {
    const out: string[] = [];
    for (const f of list) {
      for (const ch of ['≤', '≥', '≈']) {
        await document.fonts.load(`${f.style} ${f.weight} 64px "${f.family}"`, ch);
        const width = (fallback: string) => {
          const span = document.createElement('span');
          span.textContent = ch.repeat(8);
          span.style.cssText = `position:absolute;white-space:nowrap;font:${f.style} ${f.weight} 64px "${f.family}", ${fallback}`;
          document.body.append(span);
          const w = span.getBoundingClientRect().width;
          span.remove();
          return w;
        };
        if (Math.abs(width('monospace') - width('serif')) > 0.5) out.push(`${f.family} ${f.weight} ${f.style} ${ch}`);
      }
    }
    return out;
  }, faces);
}

for (const path of ['/play', '/termos']) {
  test(`≤ ≥ ≈ vêm das fontes do jogo em ${path}`, async ({ page }) => {
    await page.goto(path);
    const faces = path === '/play' ? FACES : FACES.filter((f) => f.style === 'normal' && f.weight !== 500);
    expect(await fallbackGlyphs(page, faces)).toEqual([]);
  });
}

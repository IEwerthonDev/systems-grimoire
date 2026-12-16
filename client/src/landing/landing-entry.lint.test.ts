import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * AD-061 + AD-160: o chunk de entrada da landing tem 35 KB gzip e o motor cresce a cada regra nova.
 * Nada que o `main.ts` importa de forma estática (seguindo os imports estáticos até o fim) pode chegar
 * ao motor (`libs/shared/src/simulation/`), ao normalizador do grafo nem ao barrel de `@sdq/shared`:
 * o palco usa o motor por import dinâmico (`stage-engine.ts`). `import type` e `import()` não contam.
 */
const CLIENT_SRC = path.resolve(__dirname, '..');
const SHARED_SRC = path.resolve(CLIENT_SRC, '../../libs/shared/src');
const ENTRY = path.join(CLIENT_SRC, 'main.ts');

const STATIC_IMPORT = /^\s*(?:import|export)\s+(?!type\b)(?:[^;'"]*?\bfrom\s+)?['"]([^'"]+)['"]/gms;

function resolve(from: string, spec: string): string | null {
  let base: string;
  if (spec === '@sdq/shared') base = path.join(SHARED_SRC, 'index');
  else if (spec.startsWith('@sdq/shared/')) base = path.join(SHARED_SRC, spec.slice('@sdq/shared/'.length));
  else if (spec.startsWith('.')) base = path.resolve(path.dirname(from), spec);
  else return null;
  for (const candidate of [base, `${base}.ts`, path.join(base, 'index.ts')]) {
    if (candidate.endsWith('.ts') && existsSync(candidate)) return candidate;
  }
  return null;
}

function staticClosure(entry: string): Set<string> {
  const seen = new Set<string>();
  const stack = [entry];
  while (stack.length) {
    const file = stack.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    for (const m of readFileSync(file, 'utf8').matchAll(STATIC_IMPORT)) {
      const next = resolve(file, m[1]!);
      if (next) stack.push(next);
    }
  }
  return seen;
}

describe('chunk de entrada da landing (AD-160)', () => {
  const closure = [...staticClosure(ENTRY)].map((f) => path.relative(path.resolve(CLIENT_SRC, '../..'), f));

  it('segue os imports estáticos (o palco e a landing estão no fecho)', () => {
    expect(closure).toContain('client/src/landing/horde-stage.ts');
    expect(closure).toContain('client/src/landing/stage-graph.ts');
  });

  it('não leva o motor, o normalizador nem o barrel de @sdq/shared', () => {
    const heavy = closure.filter(
      (f) => f.startsWith('libs/shared/src/simulation/') || f === 'libs/shared/src/schema/normalize-graph.ts' || f === 'libs/shared/src/index.ts',
    );
    expect(heavy).toEqual([]);
  });

  it('o motor do palco fica fora do fecho estático', () => {
    expect(closure).not.toContain('client/src/landing/stage-engine.ts');
  });

  it('a demo jogável (controle e motor) também fica fora: chega por import() quando aparece (AD-185)', () => {
    expect(closure).not.toContain('client/src/landing/landing-demo.ts');
    expect(closure).not.toContain('client/src/landing/demo-engine.ts');
    expect(closure).not.toContain('client/src/landing/demo-copy.ts');
  });
});

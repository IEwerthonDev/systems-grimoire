import { describe, expect, it } from 'vitest';
import { getComponentsForTier } from '../catalog/component-catalog';
import { COMPONENT_PURPOSE, FINDING_TEXTS, RULE_TEXTS } from '../judge/finding-texts';
import { BUDGET_REFERENCE_GRAPHS } from '../problems/budget-fixtures';
import { BOONS } from '../rogue/boons';
import { CURSES } from '../rogue/curses';
import { RELICS } from '../rogue/relics';
import { ENGINE_REASON_CODES, engineReasonText } from '../simulation/engine-reasons';
import { mentionsRealBrand } from './real-brands';

function strings(value: unknown, onlyKey?: RegExp, out: string[] = []): string[] {
  if (Array.isArray(value)) value.forEach((v) => strings(v, onlyKey, out));
  else if (value && typeof value === 'object') {
    for (const [key, v] of Object.entries(value)) {
      if (typeof v === 'string') {
        if (!onlyKey || onlyKey.test(key)) out.push(v);
      } else strings(v, onlyKey, out);
    }
  } else if (typeof value === 'string' && !onlyKey) out.push(value);
  return out;
}

describe('textos que o jogador vê não citam marca real', () => {
  it('catálogo das runas (nome, descrição e quando usar)', () => {
    const hits = getComponentsForTier(2).flatMap((m) => [m.label, m.description, m.whenToUse]).filter(mentionsRealBrand);
    expect(hits).toEqual([]);
  });

  it('achados, regras e propósito das peças do juiz, em PT e EN', () => {
    expect(strings([RULE_TEXTS, FINDING_TEXTS, COMPONENT_PURPOSE]).filter(mentionsRealBrand)).toEqual([]);
  });

  it('motivos do motor em PT e EN', () => {
    const texts = ENGINE_REASON_CODES.flatMap((code) => [engineReasonText({ code, pct: 90 }, 'pt-BR'), engineReasonText({ code, pct: 90 }, 'en')]);
    expect(texts.filter(mentionsRealBrand)).toEqual([]);
  });

  it('nomes das peças dos desenhos prontos que o Laboratório abre', () => {
    const labels = Object.values(BUDGET_REFERENCE_GRAPHS).flatMap((g) => g.nodes.map((n) => n.label));
    expect(labels.filter(mentionsRealBrand)).toEqual([]);
  });

  it('maldições, bênçãos e relíquias do Ultimato', () => {
    expect(strings([CURSES, BOONS, RELICS], /(Pt|En)$/).filter(mentionsRealBrand)).toEqual([]);
  });
});

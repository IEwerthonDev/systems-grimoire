import { describe, expect, it } from 'vitest';
import { getComponentsForTier } from '../catalog/component-catalog';
import { COMPONENT_PURPOSE, FINDING_TEXTS, RULE_TEXTS } from '../judge/finding-texts';
import { BUDGET_REFERENCE_GRAPHS } from '../problems/budget-fixtures';
import { BOONS } from '../rogue/boons';
import { CURSES } from '../rogue/curses';
import { RELICS } from '../rogue/relics';
import { ENGINE_REASON_CODES, engineReasonText } from '../simulation/engine-reasons';
import { mentionsRealBrand, neutralizeRealBrands, REAL_BRAND_GENERIC, REAL_BRANDS, realBrandsInstruction } from './real-brands';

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

describe('salvaguarda da resposta da IA (neutralizeRealBrands)', () => {
  it('toda marca da lista tem um termo genérico, e o termo não é marca', () => {
    for (const brand of REAL_BRANDS) {
      const generic = REAL_BRAND_GENERIC[brand.toLowerCase()];
      expect(generic, brand).toBeDefined();
      expect(mentionsRealBrand(generic!['pt-BR']) || mentionsRealBrand(generic!.en), brand).toBe(false);
    }
  });

  it('nenhuma marca da lista sobrevive, em PT e EN', () => {
    for (const brand of REAL_BRANDS) {
      for (const locale of ['pt-BR', 'en'] as const) {
        expect(mentionsRealBrand(neutralizeRealBrands(`Use ${brand} aqui.`, locale)), `${brand} ${locale}`).toBe(false);
      }
    }
  });

  it('troca pela runa ou pelo tipo de produto, na língua da resposta', () => {
    expect(neutralizeRealBrands('Ponha um Redis na frente do Postgres.', 'pt-BR')).toBe('Ponha um Cache na frente do SQL Database.');
    expect(neutralizeRealBrands('Como o iFood faz, use KAFKA.', 'pt-BR')).toBe('Como o app de delivery faz, use Event Log.');
    expect(neutralizeRealBrands('Like Uber does with mongodb.', 'en')).toBe('Like ride-hailing app does with NoSQL Database.');
    expect(neutralizeRealBrands('Store files in Amazon S3 and run AWS Lambda.', 'en')).toBe('Store files in Object Storage and run Serverless Function.');
    expect(neutralizeRealBrands('Rode no Google Cloud.', 'pt-BR')).toBe('Rode no provedor de nuvem.');
  });

  it('não mexe em texto sem marca nem em palavra comum que só é marca com maiúscula', () => {
    const plain = 'Zoomed in: the lambda of the queue was a discord, p99 120 ms. Superman.';
    expect(neutralizeRealBrands(plain, 'en')).toBe(plain);
    expect(neutralizeRealBrands('Call it like Zoom does.', 'en')).toBe('Call it like video-call app does.');
    expect(neutralizeRealBrands('', 'en')).toBe('');
  });
});

describe('instrução dos prompts de IA', () => {
  it('proíbe marcas nas duas línguas e leva a lista inteira', () => {
    const pt = realBrandsInstruction('pt-BR');
    const en = realBrandsInstruction('en');
    expect(pt).toMatch(/Nunca cite marcas, empresas ou produtos reais/);
    expect(en).toMatch(/Never name real brands, companies or products/);
    for (const brand of REAL_BRANDS) {
      expect(pt).toContain(brand);
      expect(en).toContain(brand);
    }
  });
});

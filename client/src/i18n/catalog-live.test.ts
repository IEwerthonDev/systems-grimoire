import { describe, expect, it } from 'vitest';
import { mentionsRealBrand } from '@sdq/shared';
import { LIVE_UI_EN, LIVE_UI_PT_BR } from './catalog-live';

const vars = (s: string): string[] => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).sort();

describe('textos do entrevistador ao vivo e do duelo (AD-176 a AD-179)', () => {
  it('PT e EN com as mesmas chaves e os mesmos marcadores, nenhum vazio', () => {
    expect(Object.keys(LIVE_UI_EN).sort()).toEqual(Object.keys(LIVE_UI_PT_BR).sort());
    for (const key of Object.keys(LIVE_UI_EN)) {
      expect(LIVE_UI_EN[key]!.trim(), key).not.toBe('');
      expect(vars(LIVE_UI_EN[key]!), key).toEqual(vars(LIVE_UI_PT_BR[key]!));
    }
  });

  it('nenhum texto cita marca real', () => {
    const all = [...Object.values(LIVE_UI_EN), ...Object.values(LIVE_UI_PT_BR)];
    expect(all.filter(mentionsRealBrand)).toEqual([]);
  });
});

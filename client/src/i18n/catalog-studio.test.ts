import { describe, expect, it } from 'vitest';
import { mentionsRealBrand } from '@sdq/shared';
import { STUDIO_UI_EN, STUDIO_UI_PT_BR } from './catalog-studio';

const vars = (s: string): string[] => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).sort();

describe('textos do import de YAML e do vídeo vertical (AD-173, AD-175)', () => {
  it('PT e EN com as mesmas chaves e os mesmos marcadores, nenhum vazio', () => {
    expect(Object.keys(STUDIO_UI_EN).sort()).toEqual(Object.keys(STUDIO_UI_PT_BR).sort());
    for (const key of Object.keys(STUDIO_UI_EN)) {
      expect(STUDIO_UI_EN[key]!.trim(), key).not.toBe('');
      expect(vars(STUDIO_UI_EN[key]!), key).toEqual(vars(STUDIO_UI_PT_BR[key]!));
    }
  });

  it('nenhum texto cita marca real (nem a do orquestrador nem a do contêiner)', () => {
    const all = [...Object.values(STUDIO_UI_EN), ...Object.values(STUDIO_UI_PT_BR)];
    expect(all.filter(mentionsRealBrand)).toEqual([]);
  });
});

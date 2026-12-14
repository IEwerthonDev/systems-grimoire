import { describe, expect, it } from 'vitest';
import { evaluateSimulation } from '@sdq/shared/simulation/evaluate-simulation';
import { evaluateSimulationWith } from '@sdq/shared/simulation/evaluate-core';
import { evaluateStage, stageGraph } from './stage-engine';
import { rpsToSlider, sliderToRps, STAGE_MAX_RPS, STAGE_MIN_RPS } from './stage-graph';

describe('landing stage runs the real engine on the tutorial graph', () => {
  it('o núcleo sem caos nem escritas duplicadas dá os mesmos números do motor inteiro (AD-061)', () => {
    for (const rps of [STAGE_MIN_RPS, 4_000, 20_000, STAGE_MAX_RPS]) {
      const { duplicateWritePct: _pct, duplicateWrites: _dup, ...full } = evaluateSimulation(stageGraph(rps));
      expect(evaluateSimulationWith(stageGraph(rps), null, {})).toEqual(full);
    }
  });

  it('at 500 RPS the queue is the bottleneck (matches production)', () => {
    const s = evaluateStage(500);
    expect(s.bottleneck?.id).toBe('mq');
  });

  it('at 80.000 RPS more than one node is hot', () => {
    const s = evaluateStage(80_000);
    expect(s.hot.length).toBeGreaterThan(1);
  });

  it('slider is log scale from 500 to 80.000', () => {
    expect(sliderToRps(0)).toBe(STAGE_MIN_RPS);
    expect(sliderToRps(1000)).toBe(STAGE_MAX_RPS);
    expect(sliderToRps(500)).toBeGreaterThan(5000);
    expect(sliderToRps(500)).toBeLessThan(8000);
    expect(rpsToSlider(500)).toBe(0);
    expect(rpsToSlider(80_000)).toBe(1000);
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { JudgeResult } from '@sdq/shared';
import {
  getCollapsedSummary,
  mountResultPanel,
  VERDICT_LABELS,
} from './result-panel';

const sampleResult: JudgeResult = {
  verdict: 'PARTIAL',
  score: 75,
  summary: 'Seu design cobre o básico, mas falta cache para leituras rápidas.',
  nextStep: 'Adicione Redis na frente do banco para acelerar redirects.',
  strengths: [
    {
      title: 'Caminho em camadas',
      explanation: 'O tráfego passa por um app server antes do banco.',
      howToImprove: 'Documente caminhos de leitura e escrita.',
      whyItMatters: 'Camadas facilitam escalar cada parte.',
    },
  ],
  criticalIssues: [
    {
      title: 'Sem cache',
      explanation: 'Redirects vão direto ao banco em todo request.',
      howToImprove: 'Adicione Redis para lookups frequentes.',
      whyItMatters: 'Read-heavy workloads exigem cache.',
      severity: 'major',
    },
  ],
  improvements: [
    {
      title: 'Load Balancer',
      explanation: 'Um único app server vira gargalo.',
      howToImprove: 'Coloque um LB na frente de múltiplas instâncias.',
      whyItMatters: 'Distribui tráfego e melhora disponibilidade.',
    },
  ],
  requirementCoverage: [
    {
      requirement: 'Redirect HTTP 302',
      type: 'functional',
      status: 'partial',
      explanation: 'App existe, mas latência do redirect não está otimizada.',
    },
  ],
  judgeDebate: {
    rigorous: 'Falta cache e LB para produção.',
    pragmatic: 'Protótipo aceitável; adicione cache antes do pico.',
    consensus: 'Score 75/100 — adicionar cache eleva prontidão para produção.',
  },
  scaleNarrative: '',
};

describe('result panel', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.append(container);
  });

  afterEach(() => {
    container.remove();
    document.getElementById('sdq-result-styles')?.remove();
  });

  it('a PASS never sits next to "Críticos": its non-blocking issues are "Ressalvas", in PT and EN', async () => {
    const { setLocale } = await import('../i18n/locale');
    const pass: JudgeResult = { ...sampleResult, verdict: 'PASS', score: 86, criticalIssues: [sampleResult.criticalIssues[0]!, sampleResult.criticalIssues[0]!, sampleResult.criticalIssues[0]!] };
    setLocale('pt-BR');
    mountResultPanel(container, pass, {});
    const tab = () => container.querySelector('[data-testid="result-tab-critical"]')!.textContent;
    expect(container.querySelector('[data-testid="result-verdict-badge"]')!.textContent).toBe('Aprovado');
    expect(tab()).toBe('Ressalvas3');
    expect(container.textContent).not.toContain('Críticos');
    expect(container.textContent).toContain('Ressalvas (não impediram a aprovação)');
    container.replaceChildren();
    setLocale('en');
    mountResultPanel(container, pass, {});
    expect(tab()).toBe('Caveats3');
    container.replaceChildren();
    setLocale('pt-BR');
    mountResultPanel(container, { ...sampleResult, verdict: 'FAIL', score: 40 }, {});
    expect(tab()).toBe('Críticos1');
  });

  it('shows the judge version discreetly; results without one are v1 (AD-129)', () => {
    mountResultPanel(container, { ...sampleResult, judgeVersion: 2 }, {});
    const tag = container.querySelector<HTMLElement>('[data-testid="result-judge-version"]')!;
    expect(tag.dataset.version).toBe('2');
    expect(tag.textContent).toMatch(/v2/);
    container.replaceChildren();
    mountResultPanel(container, sampleResult, {});
    const legacy = container.querySelector<HTMLElement>('[data-testid="result-judge-version"]')!;
    expect(legacy.dataset.version).toBe('1');
    expect(legacy.textContent).toMatch(/v1/);
  });

  it('leaves the budget slot empty on quests without a cap', () => {
    mountResultPanel(container, sampleResult, {});
    expect(container.querySelector('[data-testid="result-budget"]')!.childElementCount).toBe(0);
  });

  it('shows cost vs cap and the soft-cap penalty in the budget slot', () => {
    mountResultPanel(
      container,
      { ...sampleResult, budget: { costUsd: 1650, capUsd: 1500, status: 'over', penalty: 5, enforcement: 'soft', capacityOk: true } },
      {},
    );
    const line = container.querySelector<HTMLElement>('[data-testid="result-budget-line"]')!;
    expect(line.dataset.state).toBe('over');
    expect(line.textContent).toContain('$1.650 / $1.500');
    expect(line.textContent).toContain('−5');
  });

  it('renders LLM text as plain text, never as HTML', () => {
    const payload = '<img src=x onerror="window.__xss=1"><b>bold</b>';
    mountResultPanel(
      container,
      { ...sampleResult, nextStep: payload, score: payload as unknown as number },
      {},
    );

    const nextStep = container.querySelector('[data-testid="result-next-step"]')!;
    expect(nextStep.textContent).toContain(payload);
    expect(nextStep.querySelector('img, b')).toBeNull();
    expect(container.querySelector('[data-testid="result-score"] img')).toBeNull();
  });

  it('renders verdict badge, score, summary, and next step in collapsed view', () => {
    mountResultPanel(container, sampleResult, {});

    expect(container.querySelector('[data-testid="result-verdict-badge"]')?.textContent).toBe(
      VERDICT_LABELS.PARTIAL,
    );
    expect(container.querySelector('[data-testid="result-score"]')?.textContent).toContain('75');
    expect(container.querySelector('[data-testid="result-summary"]')?.textContent).toBe(
      sampleResult.judgeDebate.consensus,
    );
    expect(container.querySelector('[data-testid="result-next-step"]')?.textContent).toContain(
      sampleResult.nextStep,
    );
    expect(
      container.querySelector<HTMLElement>('[data-testid="result-strengths"]')?.closest<HTMLElement>('[role="tabpanel"] > *')?.hidden,
    ).toBe(false);
    expect(container.querySelector('[data-testid="result-tab-summary"]')?.getAttribute('aria-selected')).toBe('true');
  });

  it('expands technical details with strengths, issues, improvements, coverage, and debate', () => {
    mountResultPanel(container, sampleResult, {});

    expect(container.querySelector('[data-testid="result-tab-critical"]')?.textContent).toContain(
      String(sampleResult.criticalIssues.length),
    );
    container.querySelector<HTMLButtonElement>('[data-testid="result-tab-critical"]')?.click();
    expect(container.querySelector('[data-testid="result-tab-critical"]')?.getAttribute('aria-selected')).toBe('true');

    expect(
      container.querySelector('[data-testid="result-strengths"]')?.textContent,
    ).toContain('Caminho em camadas');
    expect(
      container.querySelector('[data-testid="result-critical-issues"]')?.textContent,
    ).toContain('Sem cache');
    expect(
      container.querySelector('[data-testid="result-improvements"]')?.textContent,
    ).toContain('Load Balancer');
    expect(
      container.querySelector('[data-testid="result-improvements"]')?.textContent,
    ).toContain('Como melhorar: Coloque um LB na frente de múltiplas instâncias.');
    expect(
      container.querySelector('[data-testid="result-improvements"]')?.textContent,
    ).toContain('Por quê: Distribui tráfego e melhora disponibilidade.');
    expect(
      container.querySelector('[data-testid="result-requirement-coverage"]')?.textContent,
    ).toContain('Redirect HTTP 302');
    expect(
      container.querySelector('[data-testid="result-debate-rigorous"]')?.textContent,
    ).toContain('Falta cache e LB para produção.');
    expect(
      container.querySelector('[data-testid="result-debate-pragmatic"]')?.textContent,
    ).toContain('Protótipo aceitável');
    expect(
      container.querySelector('[data-testid="result-debate-consensus"]')?.textContent,
    ).toContain('Score 75/100');
  });

  it('shows the consensus as the summary and falls back to the summary without one', () => {
    mountResultPanel(container, sampleResult, {});

    expect(container.querySelector('[data-testid="result-summary"]')?.textContent).toBe(
      sampleResult.judgeDebate.consensus,
    );
    expect(getCollapsedSummary({ ...sampleResult, judgeDebate: { ...sampleResult.judgeDebate, consensus: '' } })).toBe(
      sampleResult.summary,
    );
  });

  it('renders FAIL verdict badge for failing submissions', () => {
    mountResultPanel(
      container,
      {
        ...sampleResult,
        verdict: 'FAIL',
        score: 42,
      },
      {},
    );

    expect(container.querySelector('[data-testid="result-verdict-badge"]')?.textContent).toBe(
      VERDICT_LABELS.FAIL,
    );
    expect(container.querySelector('[data-testid="result-score"]')?.textContent).toContain('42');
  });

  it('mounts as a full verdict screen with judge-sidebar testid (no right sidebar)', () => {
    mountResultPanel(container, sampleResult, {});

    const sidebar = container.querySelector('[data-testid="judge-sidebar"]') as HTMLElement;
    expect(sidebar).toBeTruthy();
    expect(sidebar.classList.contains('sdq-result')).toBe(true);
    const styles = document.getElementById('sdq-result-styles')?.textContent ?? '';
    expect(styles).toMatch(/\.sdq-result\s*\{[^}]*inset:\s*0/s);
    expect(container.querySelector('[data-testid="result-panel"]')).toBeTruthy();
  });

  it('verdict offers Próxima missão as the primary action plus canvas, retry, board and sessions', () => {
    const onNext = vi.fn();
    const onBack = vi.fn();
    const onRetry = vi.fn();
    const onLibrary = vi.fn();
    mountResultPanel(container, sampleResult, {
      onOpenSessions: vi.fn(),
      nextQuest: { title: 'Rate Limiter', onSelect: onNext },
      onBackToCanvas: onBack,
      onRetry,
      onOpenLibrary: onLibrary,
    });
    const next = container.querySelector<HTMLButtonElement>('[data-testid="result-nav-next"]')!;
    expect(next.textContent).toContain('Rate Limiter');
    expect(next.classList.contains('sdq-btn--primary')).toBe(true);
    expect(container.querySelectorAll('.sdq-btn--primary')).toHaveLength(1);
    next.click();
    container.querySelector<HTMLButtonElement>('[data-testid="result-nav-canvas"]')!.click();
    container.querySelector<HTMLButtonElement>('[data-testid="result-nav-retry"]')!.click();
    container.querySelector<HTMLButtonElement>('[data-testid="result-nav-library"]')!.click();
    expect(onNext).toHaveBeenCalled();
    expect(onBack).toHaveBeenCalled();
    expect(onRetry).toHaveBeenCalled();
    expect(onLibrary).toHaveBeenCalled();
  });

  it('hides Próxima missão when there is none (free lab)', () => {
    mountResultPanel(container, sampleResult, {});
    expect(container.querySelector<HTMLElement>('[data-testid="result-nav-next"]')!.hidden).toBe(true);
  });

  it('shows the inline saved status instead of a modal', () => {
    const panel = mountResultPanel(container, sampleResult, {});
    const saved = container.querySelector<HTMLElement>('[data-testid="result-saved"]')!;
    expect(saved.hidden).toBe(true);
    panel.setSaved(true);
    expect(saved.hidden).toBe(false);
    expect(panel.saveSlot.closest('[data-testid="result-panel"]')).toBeTruthy();
  });

  it('shows Minhas sessões link on the verdict', () => {
    const onOpenSessions = vi.fn();
    mountResultPanel(container, sampleResult, {
      onOpenSessions,
    });

    const sessionsBtn = container.querySelector(
      '[data-testid="result-open-sessions"]',
    ) as HTMLButtonElement;
    expect(sessionsBtn.hidden).toBe(false);

    sessionsBtn.click();
    expect(onOpenSessions).toHaveBeenCalled();
  });

  it('shows scale block when scaleNarrative is non-empty', () => {
    mountResultPanel(
      container,
      {
        ...sampleResult,
        scaleNarrative:
          'Plan redirect capacity for ~100,000 read RPS with cache-before-DB.',
      },
      {},
    );

    const scale = container.querySelector('[data-testid="result-scale"]') as HTMLElement;
    expect(scale).toBeTruthy();
    expect(scale.hidden).toBe(false);
    expect(
      container.querySelector('[data-testid="result-scale-narrative"]')?.textContent,
    ).toContain('100,000 read RPS');
  });

  it('hides scale block when scaleNarrative is empty', () => {
    mountResultPanel(container, sampleResult, {});

    const scale = container.querySelector('[data-testid="result-scale"]') as HTMLElement;
    expect(scale).toBeTruthy();
    expect(scale.hidden).toBe(true);
  });

  it('shows a feedback text once when the judge repeats it as title and body', () => {
    mountResultPanel(
      container,
      {
        ...sampleResult,
        strengths: [{ title: 'Cache na frente do banco', explanation: 'Cache na frente do banco', howToImprove: '', whyItMatters: '', severity: 'minor' }],
      },
      {},
    );
    const text = container.querySelector('[data-testid="result-strengths"]')?.textContent ?? '';
    expect(text.match(/Cache na frente do banco/g)).toHaveLength(1);
  });
});

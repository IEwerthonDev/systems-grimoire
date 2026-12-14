import { describe, expect, it, vi } from 'vitest';
import { mountFindingsPanel } from './findings-panel';
import type { ArchitectureFinding } from '@sdq/shared';

describe('findings-panel', () => {
  it('renders findings and hides when empty', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const panel = mountFindingsPanel(host);
    expect(panel.root.hidden).toBe(true);
    panel.setVisible(true);

    const findings: ArchitectureFinding[] = [
      {
        code: 'SPOF',
        severity: 'major',
        nodeIds: ['db'],
        reasonPt: 'SPOF pt',
        reasonEn: 'SPOF en',
      },
    ];
    panel.sync(findings);
    expect(panel.root.hidden).toBe(false);
    expect(host.querySelector('[data-testid="finding-SPOF"]')).toBeTruthy();

    panel.sync([]);
    expect(panel.root.hidden).toBe(true);
    panel.destroy();
    host.remove();
  });

  it('stays hidden while its phase is not active even when findings arrive', () => {
    const host = document.createElement('div');
    const panel = mountFindingsPanel(host);
    panel.sync([{ code: 'SPOF', severity: 'major', nodeIds: ['db'], reasonPt: 'pt', reasonEn: 'en' }]);
    expect(panel.root.hidden).toBe(true);
    panel.setVisible(true);
    expect(panel.root.hidden).toBe(false);
  });

  it('AD-133: each finding is titled in words in the player\'s language, never by its code', async () => {
    const { setLocale } = await import('../i18n/locale');
    const host = document.createElement('div');
    const panel = mountFindingsPanel(host);
    panel.setVisible(true);
    const findings: ArchitectureFinding[] = [
      { code: 'BOTTLENECK', severity: 'blocker', nodeIds: ['app'], reasonPt: 'pt', reasonEn: 'en' },
      { code: 'GAME_SESSION_MISROUTE', severity: 'major', nodeIds: ['gs'], reasonPt: 'pt', reasonEn: 'en' },
    ];
    setLocale('pt-BR');
    panel.sync(findings);
    const titles = () => [...host.querySelectorAll('.sdq-findings__code')].map((el) => el.textContent ?? '');
    expect(titles().every((title) => title.length > 0 && !/^[A-Z_]+$/.test(title))).toBe(true);
    expect(host.textContent).not.toMatch(/BOTTLENECK|GAME_SESSION_MISROUTE/);
    const pt = titles();
    setLocale('en');
    panel.sync(findings);
    expect(titles()).not.toEqual(pt);
    expect(host.textContent).not.toMatch(/BOTTLENECK|GAME_SESSION_MISROUTE/);
    setLocale('pt-BR');
  });
});

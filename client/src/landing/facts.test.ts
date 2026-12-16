import { describe, expect, it } from 'vitest';
import {
  ACHIEVEMENT_IDS,
  BASE_XP,
  DEFAULT_LATENCY_TARGET_MS,
  INCIDENT_GRADE_XP,
  INCIDENT_ONSET_S,
  getComponentsForTier,
  levelThreshold,
  listChaosEvents,
  listProblems,
  titleOf,
} from '@sdq/shared';
import { CATALOG_PT_BR as catalogPtBR } from '../i18n/catalog-pt-BR';
import { CATALOG_EN as catalogEn } from '../i18n/catalog-en';
import { copy, COPY_KEYS, type CopyKey } from './copy';
import { LANDING_FACTS } from './facts';
import { renderLandingMarkup } from './markup';
import { STAGE_MAX_RPS, STAGE_MIN_RPS } from './stage-graph';

/** Só número contado no código (LANDING-V2 §2): se o jogo mudar, este teste quebra o gate. */
describe('landing facts come from the real catalogues', () => {
  it('quests, components, failures and achievements', () => {
    expect(LANDING_FACTS.quests).toBe(listProblems().length);
    expect(LANDING_FACTS.components).toBe(getComponentsForTier(2).length);
    expect(LANDING_FACTS.failures).toBe(listChaosEvents().length);
    expect(LANDING_FACTS.achievements).toBe(ACHIEVEMENT_IDS.length);
  });

  it('traffic range, incident onset, SLO and XP', () => {
    expect([LANDING_FACTS.minRps, LANDING_FACTS.maxRps]).toEqual([STAGE_MIN_RPS, STAGE_MAX_RPS]);
    expect(LANDING_FACTS.incidentOnsetS).toBe(INCIDENT_ONSET_S);
    expect(LANDING_FACTS.latencySloMs).toBe(DEFAULT_LATENCY_TARGET_MS);
    expect([LANDING_FACTS.xpEasy, LANDING_FACTS.xpMedium, LANDING_FACTS.xpHard]).toEqual([BASE_XP.easy, BASE_XP.medium, BASE_XP.hard]);
    expect(LANDING_FACTS.incidentGradeAXp).toBe(INCIDENT_GRADE_XP.A);
  });

  it('title ladder: first level of each title and its name in both languages', () => {
    const firstLevel = new Map<string, number>();
    for (let level = 1; level <= 12; level++) if (!firstLevel.has(titleOf(level))) firstLevel.set(titleOf(level), level);
    const titles = [...firstLevel.entries()];
    expect(titles.map(([, level]) => levelThreshold(level))).toEqual([...LANDING_FACTS.titleThresholds]);
    titles.forEach(([key], i) => {
      const k = `xp.t${i + 1}` as CopyKey;
      expect(copy('pt-BR', k)).toBe(catalogPtBR[`level.title.${key}` as keyof typeof catalogPtBR]);
      expect(copy('en', k)).toBe(catalogEn[`level.title.${key}` as keyof typeof catalogEn]);
    });
  });

  it('achievement names on the page are real achievements', () => {
    const ids = ['first_seal', 'no_spof', 'survivor', 'chaos_tamer'];
    ids.forEach((id, i) => {
      for (const [loc, cat] of [['pt-BR', catalogPtBR], ['en', catalogEn]] as const) {
        expect(copy(loc, `ach.a${i + 1}` as 'ach.a1')).toBe(cat[`ach.${id}.name` as keyof typeof cat]);
        expect(copy(loc, `ach.a${i + 1}d` as 'ach.a1d')).toBe(cat[`ach.${id}.desc` as keyof typeof cat]);
      }
    });
  });

  it('failure chips name real failures', () => {
    const html = renderLandingMarkup({ locale: 'pt-BR', ultimatumEnabled: false });
    const list = /<ul class="lp-events">[\s\S]*?<\/ul>/.exec(html)![0];
    const chips = [...list.matchAll(/<li data-pt="([^"]+)" data-en="([^"]+)"/g)];
    expect(chips.length).toBeGreaterThan(3);
    const events = listChaosEvents();
    for (const [, pt, en] of chips) {
      expect(events.some((e) => e.labelPt === pt && e.labelEn.toLowerCase() === en!.toLowerCase())).toBe(true);
    }
  });

  it('no brand names, player counts or old product name on the page', () => {
    for (const locale of ['pt-BR', 'en'] as const) {
      const html = renderLandingMarkup({ locale, ultimatumEnabled: false });
      expect(html).not.toMatch(/System Design Quest|SDQ|WhatsApp|iFood|Uber|Stripe|Stack Overflow|jogadores|players/i);
    }
  });

  it('the stage and the copy name generic pieces of the Grimório, never a real product', () => {
    const brands = /\b(Redis|Postgres(?:QL)?|MySQL|Memcached|Kafka|RabbitMQ|DynamoDB|Mongo(?:DB)?|Cassandra|Nginx|S3|AWS|GCP|Azure|Cloudflare)\b/i;
    const visible = (html: string): string => {
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const labels = [...doc.querySelectorAll('[aria-label],[alt],[title],[data-pt],[data-en]')].flatMap((el) =>
        ['aria-label', 'alt', 'title', 'data-pt', 'data-en'].map((a) => el.getAttribute(a) ?? ''),
      );
      return `${doc.body.textContent} ${labels.join(' ')}`;
    };
    for (const locale of ['pt-BR', 'en'] as const) {
      for (const ultimatumEnabled of [false, true]) {
        const text = visible(renderLandingMarkup({ locale, ultimatumEnabled }));
        expect(text).not.toMatch(brands);
        for (const key of COPY_KEYS) expect(copy(locale, key)).not.toMatch(brands);
      }
    }
    const html = renderLandingMarkup({ locale: 'pt-BR', ultimatumEnabled: false });
    expect(html).toMatch(/data-testid="landing-node-redis"[\s\S]*?>Cache</);
    expect(html).toMatch(/data-testid="landing-node-db"[\s\S]*?data-k="stage.db">Banco SQL</);
    expect(renderLandingMarkup({ locale: 'en', ultimatumEnabled: false })).toMatch(/data-k="stage.db">SQL Database</);
  });
});

import { glyphMarkup } from '../theme/runes';
import { copy, copyHtml, escapeHtml, type CopyKey, type LandingLocale } from './copy';
import { LANDING_FACTS } from './facts';
import { PAGE_PATHS } from '../pages/copy';
import { RUNES_INDEX_PATH } from '../runes/paths';
import { paletteButtonMarkup } from '../ui/palette-button';
import { demoCopy, type DemoCopyKey } from './demo-copy';
import { DEMO_RPS, DEMO_TUTORIAL_ENTRY } from './demo-script';

export const SITE_URL = 'https://systems-grimoire.vercel.app';
export const REPO_URL = 'https://github.com/IEwerthonDev/systems-grimoire';
/** "Ultimato" na landing: abre o Ultimato do dia direto no jogo. */
export const ULTIMATO_ENTRY = '/play?ultimato=daily';

/** Nós do palco: o grafo do tutorial (o mesmo de `stage-graph.ts`). */
export const LANDING_STAGE_NODES = [
  { id: 'web', type: 'client_web', name: 'Web', rarity: 'normal' },
  { id: 'lb', type: 'load_balancer', name: 'Load Balancer', rarity: 'magic' },
  { id: 'app', type: 'app_server', name: 'App Server', rarity: 'rare', replicas: 3 },
  { id: 'redis', type: 'cache_redis', name: 'Cache', rarity: 'unique' },
  { id: 'db', type: 'sql_db', name: 'Banco SQL', rarity: 'unique' },
  { id: 'mq', type: 'message_queue', name: 'Fila', rarity: 'rare' },
] as const;

/** Seção da demo jogável (AD-185): estática e bilíngue; `landing-demo.ts` chega sob demanda e dá vida. */
export function renderDemoMarkup(locale: LandingLocale): string {
  const bi = (key: DemoCopyKey, vars: Record<string, string | number> = {}, tag = 'span', attrs = ''): string => {
    const pt = demoCopy('pt-BR', key, { ...vars, rps: fmt('pt-BR', DEMO_RPS) });
    const en = demoCopy('en', key, { ...vars, rps: fmt('en', DEMO_RPS) });
    return `<${tag}${attrs ? ` ${attrs}` : ''} data-pt="${escapeHtml(pt)}" data-en="${escapeHtml(en)}">${escapeHtml(locale === 'en' ? en : pt)}</${tag}>`;
  };
  const node = (id: 'users' | 'lb' | 'app' | 'db', type: string, rarity: string, name: string): string => `
<div class="lp-demo__node" data-id="${id}" data-rarity="${rarity}" data-state="idle" data-testid="landing-demo-node-${id}">
<span class="lp-demo__flag" hidden>${glyphMarkup('ui-flame', '')}${bi('down')}</span>
<div class="lp-demo__nhead"><span class="lp-demo__socket">${glyphMarkup(`rune-${type}`, '')}</span><span class="lp-demo__name">${name}${id === 'app' ? ' <span class="lp-demo__reps" data-testid="landing-demo-reps">×1</span>' : ''}</span></div>
<div class="lp-demo__vigor"><div class="lp-meter"><span></span></div><span class="lp-demo__num">${id === 'users' ? '0 req/s' : '0%'}</span></div>
</div>`;
  const wire = (edge: string): string => `<span class="lp-demo__wire" data-edge="${edge}" aria-hidden="true"><i></i><i></i><i></i><b class="lp-demo__wrps"></b></span>`;
  const step = (n: 1 | 2 | 3): string => `<li data-step="${n}"${n === 1 ? ' aria-current="step"' : ''}><b>${n}</b>${bi(`s${n}`)}</li>`;
  return `<section class="lp-sec lp-demo" id="demo" aria-labelledby="lp-h-demo" data-demo data-phase="idle" data-testid="landing-demo">
<div class="lp-demo__head">${bi('h2', {}, 'h2', 'id="lp-h-demo"')}${bi('lede', {}, 'p', 'class="lp-lede"')}</div>
<div class="lp-demo__board">
<ol class="lp-demo__steps">${step(1)}${step(2)}${step(3)}</ol>
<div class="lp-demo__flow">${node('users', 'client_web', 'normal', bi('users'))}${wire('users-lb')}${node('lb', 'load_balancer', 'magic', 'Load Balancer')}${wire('lb-app')}${node('app', 'app_server', 'rare', 'App Server')}${wire('app-db')}${node('db', 'sql_db', 'unique', bi('db'))}</div>
<div class="lp-demo__talk">
${bi('idleSay', {}, 'p', 'class="lp-demo__say" aria-live="polite" data-testid="landing-demo-say"')}
${bi('idleDo', {}, 'p', 'class="lp-demo__do" data-testid="landing-demo-do"')}
</div>
<div class="lp-demo__acts">
<button type="button" class="lp-btn lp-btn--primary" data-demo-act="release" data-testid="landing-demo-release">${glyphMarkup('ui-play', '')}${bi('release')}<span class="lp-mono" data-pt="${fmt('pt-BR', DEMO_RPS)} req/s" data-en="${fmt('en', DEMO_RPS)} req/s">${fmt(locale, DEMO_RPS)} req/s</span></button>
<button type="button" class="lp-btn" data-demo-act="replica" data-testid="landing-demo-replica" disabled>${bi('replica')}</button>
<a class="lp-btn lp-btn--primary" href="${DEMO_TUTORIAL_ENTRY}" data-play-href data-testid="landing-demo-cta" hidden>${glyphMarkup('ui-play', '')}${bi('cta')}</a>
<button type="button" class="lp-btn lp-btn--ghost" data-demo-act="reset" data-testid="landing-demo-reset" hidden>${bi('reset')}</button>
</div>
${bi('legend', {}, 'p', 'class="lp-demo__legend"')}
</div>
</section>`;
}

export interface LandingMarkupOptions {
  locale: LandingLocale;
  ultimatumEnabled: boolean;
}

function fmt(locale: LandingLocale, n: number): string {
  return new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'pt-BR').format(n);
}

export function renderLandingMarkup({ locale, ultimatumEnabled }: LandingMarkupOptions): string {
  const k = (key: CopyKey, tag = 'span', attrs = ''): string =>
    `<${tag} data-k="${key}"${attrs ? ` ${attrs}` : ''}>${copyHtml(locale, key)}</${tag}>`;
  const aria = (key: CopyKey): string => `aria-label="${escapeHtml(copy(locale, key))}" data-k-aria="${key}"`;
  const icon = (id: string, cls = ''): string => glyphMarkup(id, cls);
  const f = LANDING_FACTS;
  const legal = (id: 'terms' | 'privacy'): string =>
    `<a class="lp-link" href="${PAGE_PATHS[id][locale]}" data-href-pt="${PAGE_PATHS[id]['pt-BR']}" data-href-en="${PAGE_PATHS[id].en}">${k(`foot.${id}`)}</a>`;

  const runes = (key: 'foot.runes' | 'facts.runes', testId: string): string =>
    `<a class="lp-link" href="${RUNES_INDEX_PATH[locale]}" data-href-pt="${RUNES_INDEX_PATH['pt-BR']}" data-href-en="${RUNES_INDEX_PATH.en}" data-testid="${testId}">${k(key)}</a>`;

  const node = (n: (typeof LANDING_STAGE_NODES)[number]): string => {
    const reps = 'replicas' in n ? ` <span class="lp-node__reps">×${n.replicas}</span>` : '';
    const name = n.id === 'mq' ? k('stage.queue') : n.id === 'db' ? k('stage.db') : n.id === 'lb' ? '<span class="lp-lb-long">Load Balancer</span><span class="lp-lb-short">LB</span>' : n.name;
    const vigor = n.id === 'web' ? '' : '<div class="lp-node__vigor"><div class="lp-meter"><span></span></div><span class="lp-node__num"></span></div>';
    return `<div class="lp-node" data-id="${n.id}" data-rarity="${n.rarity}" data-testid="landing-node-${n.id}">
<span class="lp-node__flag" hidden>${icon('ui-flame')}${k('stage.flag')}</span>
<div class="lp-node__head"><span class="lp-node__socket">${icon(`rune-${n.type}`)}</span><span class="lp-node__name">${name}${reps}</span></div>${vigor}</div>`;
  };

  const curse = (i: 1 | 2 | 3, sig: string, rune: string, rarity: string, picked: boolean): string => `
<li class="lp-curse"${picked ? ' data-picked="true"' : ''}>
${picked ? `<span class="lp-curse__picked">${k('ult.picked')}</span>` : ''}
<span class="lp-curse__sig">${icon(sig)}</span>
<h3 data-k="ult.c${i}.name">${copyHtml(locale, `ult.c${i}.name` as CopyKey)}</h3>
<div><p class="lp-curse__target"><span class="lp-r-${rarity}">${icon(rune)}</span>${k(`ult.c${i}.target` as CopyKey)}</p>
<p class="lp-curse__fx" data-k="ult.c${i}.fx">${copyHtml(locale, `ult.c${i}.fx` as CopyKey)}</p></div>
<p class="lp-relic">${icon('ui-crown')}${k(`ult.c${i}.relic` as CopyKey)}</p>
</li>`;

  const titles = f.titleThresholds
    .map((xp, i) => `<li${i < 2 ? ' class="on"' : ''}>${k(`xp.t${i + 1}` as CopyKey, 'b')}<span class="lp-mono">${fmt(locale, xp)} XP</span></li>`)
    .join('');

  const ach = (i: 1 | 2 | 3 | 4, glyph: string, on: boolean): string => `
<li${on ? '' : ' class="locked"'}><span class="lp-ach__s">${icon(glyph)}</span><div>${k(`ach.a${i}` as CopyKey, 'b')}${k(`ach.a${i}d` as CopyKey)}</div>${k(on ? 'ach.on' : 'ach.off', 'span', 'class="lp-mono"')}</li>`;

  const events = [
    ['Queda de instância', 'Instance crash'],
    ['Partição de rede', 'Network partition'],
    ['Avalanche no cache', 'Cache stampede'],
    ['Pico de tráfego', 'Traffic surge'],
    ['Zona de disponibilidade', 'Availability zone'],
    ['Disco corrompido', 'Disk corruption'],
  ]
    .map(([pt, en]) => `<li data-pt="${pt}" data-en="${en}">${locale === 'en' ? en : pt}</li>`)
    .join('');

  const play = (testid: string): string =>
    `<a class="lp-btn lp-btn--primary lp-btn--hero" href="/play" data-play data-testid="${testid}">${icon('ui-play')}${k('cta.play', 'span', 'data-cta')}</a>`;

  return `<header class="lp-top">
<a class="lp-brand" href="/" aria-label="Systems Grimoire"><picture><source media="(max-width: 640px)" srcset="/brand/selo.svg" type="image/svg+xml" /><img src="/brand/logo-horizontal-compacto.svg" alt="Systems Grimoire" width="190" height="44" /></picture></a>
<div class="lp-locale" role="group" ${aria('top.locale')}><button type="button" lang="en" data-lang="en" aria-pressed="${locale === 'en'}" data-testid="landing-locale-en">EN</button><button type="button" lang="pt-BR" data-lang="pt-BR" aria-pressed="${locale === 'pt-BR'}" data-testid="landing-locale-pt-BR">PT</button></div>
${paletteButtonMarkup(`${aria('top.palette')} title="${escapeHtml(copy(locale, 'top.palette'))}"`, 'landing-palette-open')}
<a class="lp-btn lp-btn--ghost lp-signin-top" href="/api/auth/google" data-signin data-testid="landing-signin-top">${k('top.signIn')}</a>
<a class="lp-avatar" href="/play" data-play data-avatar hidden data-testid="landing-avatar"><span class="lp-avatar__initial" aria-hidden="true"></span></a>
</header>
<main>
<section class="lp-hero" aria-labelledby="lp-h1">
<div class="lp-field" aria-hidden="true"><div class="lp-grid"></div><svg class="lp-horde"></svg><div class="lp-world"><svg class="lp-edges"></svg>${LANDING_STAGE_NODES.map(node).join('')}</div></div>
<div class="lp-hero__text">
<h1 id="lp-h1">${k('h1.a', 'span', 'class="lp-h1-line"')} ${k('h1.b', 'span', 'class="lp-h1-line"')}</h1>
${k('lede', 'p', 'class="lp-hero__lede"')}
<div class="lp-modes" role="group" ${aria('mode.aria')}>
<a class="lp-mode" href="/play" data-play data-testid="landing-mode-missions">${icon('ui-seal', 'lp-mode__icon')}<span class="lp-mode__text">${k('mode.missions', 'b')}${k('cta.play', 'span', 'class="lp-mode__sub" data-cta data-testid="landing-play-guest"')}</span></a>
${ultimatumEnabled
    ? `<a class="lp-mode" href="${ULTIMATO_ENTRY}" data-play-ultimato data-testid="landing-mode-ultimatum">${icon('ui-flame', 'lp-mode__icon')}<span class="lp-mode__text">${k('mode.ult', 'b')}${k('mode.ultSub', 'span', 'class="lp-mode__sub"')}</span></a>`
    : `<span class="lp-mode" aria-disabled="true" data-testid="landing-mode-ultimatum">${icon('ui-flame', 'lp-mode__icon')}<span class="lp-mode__text">${k('mode.ult', 'b')}${k('ult.tagSoon', 'span', 'class="lp-mode__sub"')}</span></span>`}
</div>
<div class="lp-ctas"><a class="lp-btn lp-btn--google" href="/api/auth/google" data-signin data-testid="landing-signin">${k('cta.signIn')}</a></div>
${k('fine', 'p', 'class="lp-fine"')}
</div>
<div class="lp-ctl">
<label for="lp-traffic" data-k="stage.traffic">${copyHtml(locale, 'stage.traffic')}</label>
<input id="lp-traffic" type="range" min="0" max="1000" value="546" aria-describedby="lp-msg" aria-valuetext="${fmt(locale, 8000)} RPS" data-testid="landing-traffic" />
<output id="lp-rps" for="lp-traffic">${fmt(locale, 8000)} RPS</output>
<p class="lp-ctl__msg" id="lp-msg" aria-live="polite" data-testid="landing-readout"></p>
</div>
</section>
${renderDemoMarkup(locale)}

<div class="lp-band">
<section class="lp-sec lp-inc" aria-labelledby="lp-h-inc">
<div>
${k('inc.h2', 'h2', 'id="lp-h-inc"')}
${k('inc.lede', 'p', 'class="lp-lede"')}
<ul class="lp-events">${events}<li class="lp-events__more" data-k="inc.more">${copyHtml(locale, 'inc.more')}</li></ul>
</div>
<figure class="lp-incp" ${aria('inc.aria')}>
<div class="lp-incp__bar"><span class="lp-sev">SEV-2</span>${k('inc.title', 'b')}<span class="lp-clock">T+0:31</span></div>
<div class="lp-incp__meters">
<div>${k('inc.availability', 'span', 'class="lp-k"')}<span class="lp-v">${locale === 'en' ? '96.2%' : '96,2%'}</span><span class="lp-slo">SLO ${locale === 'en' ? '99.9%' : '99,9%'}</span></div>
<div>${k('inc.p99', 'span', 'class="lp-k"')}<span class="lp-v">612 ms</span><span class="lp-slo">SLO ${f.latencySloMs} ms</span></div>
</div>
<ol class="lp-timeline">
<li data-kind="incident"><time>T+0:${String(f.incidentOnsetS).padStart(2, '0')}</time>${k('inc.tl1')}</li>
<li data-kind="alert"><time>T+0:14</time>${k('inc.tl2')}</li>
<li data-kind="action"><time>T+0:19</time>${k('inc.tl3')}</li>
<li data-kind="recover"><time>T+0:48</time>${k('inc.tl4')}</li>
</ol>
<div class="lp-incp__end"><span class="lp-grade">A</span>${k('inc.grade')}<span class="lp-inc-xp">+${f.incidentGradeAXp} XP</span></div>
</figure>
</section>
</div>

<section class="lp-sec lp-ult" aria-labelledby="lp-h-ult" data-testid="landing-ultimatum">
<div class="lp-ult__head">
<h2 id="lp-h-ult">${k('ult.h2')} ${k(ultimatumEnabled ? 'ult.tagNew' : 'ult.tagSoon', 'span', `class="lp-tag" data-testid="landing-ultimatum-tag"`)}</h2>
<div class="lp-round" aria-hidden="true">${k('ult.round', 'b')}<div class="lp-pips"><i class="done"></i><i class="done"></i><i class="done"></i><i class="now"></i><i></i><i></i><i></i></div></div>
</div>
${k('ult.lede', 'p', 'class="lp-lede"')}
<ul class="lp-curses" ${aria('ult.aria')}>${curse(1, 'ui-flame', 'rune-cache_redis', 'unique', false)}${curse(2, 'ui-skull', 'rune-sql_db', 'unique', true)}${curse(3, 'ui-bolt', 'rune-load_balancer', 'magic', false)}</ul>
<div class="lp-ult__foot">
${k('ult.foot', 'p')}
<div class="lp-relics" ${aria('ult.relicsAria')}><span>${icon('ui-crown')}${k('ult.r1')}</span><span>${icon('ui-crown')}${k('ult.r2')}</span></div>
</div>
</section>

<section class="lp-sec" aria-labelledby="lp-h-court">
${k('court.h2', 'h2', 'id="lp-h-court"')}
${k('court.lede', 'p', 'class="lp-lede"')}
<div class="lp-court" role="group" ${aria('court.aria')}>
<article class="lp-judge"><div class="lp-judge__who">${icon('ui-scales')}<div>${k('court.strict', 'b')}${k('court.strictSub')}</div></div>
<ul><li><span class="lp-ok">${icon('ui-check')}</span>${k('court.s1')}</li><li><span class="lp-hot">${icon('ui-x')}</span>${k('court.s2')}</li></ul></article>
<div class="lp-seal"><span class="lp-corners"><i></i><i></i><i></i><i></i></span>${icon('ui-seal', 'lp-seal__icon')}<div class="lp-seal__score">85<small>/100</small></div>${k('court.passed', 'div', 'class="lp-seal__word"')}${k('court.quote', 'q')}</div>
<article class="lp-judge"><div class="lp-judge__who">${icon('ui-sage')}<div>${k('court.pragmatic', 'b')}${k('court.pragmaticSub')}</div></div>
<ul><li><span class="lp-ok">${icon('ui-check')}</span>${k('court.p1')}</li><li><span class="lp-hot">${icon('ui-x')}</span>${k('court.p2')}</li></ul></article>
</div>
</section>

<section class="lp-sec" aria-labelledby="lp-h-xp">
${k('xp.h2', 'h2', 'id="lp-h-xp"')}
${k('xp.lede', 'p', 'class="lp-lede"')}
<div class="lp-xp">
<div role="group" ${aria('xp.aria')}>
<ol class="lp-ladder">${titles}</ol>
<div class="lp-xpbar"><div class="lp-xpbar__row">${k('xp.level')}<span class="lp-mono">340 / 500 XP</span></div><div class="lp-xpbar__track"><span></span><b></b></div></div>
<div class="lp-earn"><div>${k('xp.easy')}<b>+${f.xpEasy}</b></div><div>${k('xp.medium')}<b>+${f.xpMedium}</b></div><div>${k('xp.hard')}<b>+${f.xpHard}</b></div></div>
</div>
<div><ul class="lp-ach">${ach(1, 'ui-seal', true)}${ach(2, 'ui-eye', true)}${ach(3, 'ui-skull', false)}${ach(4, 'ui-flame', false)}</ul>${k('ach.more', 'p', 'class="lp-ach__more"')}</div>
</div>
</section>

<section class="lp-facts" ${aria('facts.aria')} data-testid="landing-facts">
<dl>
<div><dt>${f.quests}</dt>${k('facts.quests', 'dd')}</div>
<div><dt>${f.components}</dt><dd><span data-k="facts.components">${copyHtml(locale, 'facts.components')}</span><br />${runes('facts.runes', 'landing-runes')}</dd></div>
<div><dt>${f.failures}</dt>${k('facts.failures', 'dd')}</div>
<div><dt>${f.achievements}</dt>${k('facts.achievements', 'dd')}</div>
<div><dt>PT/EN</dt>${k('facts.locale', 'dd')}</div>
<div><dt>MIT</dt>${k('facts.license', 'dd')}</div>
</dl>
</section>

<section class="lp-close" aria-labelledby="lp-h-close">
<div>${k('close.h2', 'h2', 'id="lp-h-close"')}${k('close.p', 'p')}</div>
${play('landing-play-guest-bottom')}
</section>
</main>
<footer class="lp-foot"><a class="lp-link" href="${REPO_URL}" rel="noopener" target="_blank">${k('foot.repo')}</a>${runes('foot.runes', 'landing-foot-runes')}${legal('terms')}${legal('privacy')}${k('foot.made', 'span')}</footer>`;
}

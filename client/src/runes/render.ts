import { getComponentMeta, CATEGORY_RARITY } from '../../../libs/shared/src/catalog/component-catalog';
import { getCurse } from '../../../libs/shared/src/rogue/curses';
import { profileOf } from '../../../libs/shared/src/simulation/component-profiles';
import type { ComponentType } from '../../../libs/shared/src/schema/component-types';
import { glyphMarkup } from '../theme/runes';
import { paletteButtonMarkup } from '../ui/palette-button';
import { t } from '../i18n/t';
import { componentUse, normalizeSearch } from '../ui/component-search';
import { renderDiagram } from './diagram';
import { engineFacts, fillFacts, profileFacts } from './facts';
import { RUNE_CATEGORY_ORDER, RUNE_IDS, RUNES_INDEX_PATH, runePath, type RuneLocale } from './ids';
import { cursesHeldBy } from './links';
import { RUNE_PAIRS } from './pairs';
import { resolveRuneTerm } from './terms';
import type { RuneSheet } from './types';

export type RuneSheets = Readonly<Record<ComponentType, RuneSheet>>;
export const SITE_ORIGIN = 'https://systems-grimoire.vercel.app';
export const SANDBOX_URL = '/play/sandbox';

const other = (locale: RuneLocale): RuneLocale => (locale === 'en' ? 'pt-BR' : 'en');
const tr = (key: string, locale: RuneLocale, vars: Record<string, string | number> = {}): string =>
  Object.entries(vars).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, String(v)), t(key, locale));

export function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Sheet text is plain; `code` spans become <code>. Escaped first, so nothing else turns into markup. */
function inline(text: string): string {
  return esc(text).replace(/`([^`]+)`/g, '<code>$1</code>');
}

export function runeName(id: ComponentType): string {
  return getComponentMeta(id).label;
}

function runeTag(id: ComponentType, locale: RuneLocale): string {
  const meta = getComponentMeta(id);
  return tr('runes.sheet.tag', locale, { rarity: t(`rarity.${CATEGORY_RARITY[meta.category]}`, locale), category: t(`category.${meta.category}`, locale) });
}

function runeLink(id: ComponentType, locale: RuneLocale): string {
  return `<a class="rn-chip" href="${runePath(id, locale)}" data-rune="${id}" data-rarity="${CATEGORY_RARITY[getComponentMeta(id).category]}">${glyphMarkup(`rune-${id}`, 'rn-chip__glyph')}<span>${esc(runeName(id))}</span></a>`;
}

function curseName(id: string, locale: RuneLocale): string {
  const def = getCurse(id as Parameters<typeof getCurse>[0]);
  if (!def) return id;
  return locale === 'en' ? def.nameEn : def.namePt;
}

function curseCounter(id: string, locale: RuneLocale): string {
  const def = getCurse(id as Parameters<typeof getCurse>[0]);
  if (!def) return '';
  return locale === 'en' ? def.counterEn : def.counterPt;
}

function engineTable(id: ComponentType, locale: RuneLocale): string {
  const p = profileOf(id);
  if (p.role === 'source') return '';
  const f = profileFacts(id, locale);
  const rows: Array<[string, string]> = [[tr('runes.engine.role', locale), tr(`runes.role.${p.role}`, locale)]];
  if (p.role !== 'sink') {
    rows.push([tr('runes.engine.readMs', locale), f.readMs!]);
    if (p.writeServiceMs !== p.readServiceMs) rows.push([tr('runes.engine.writeMs', locale), f.writeMs!]);
  }
  rows.push([tr('runes.engine.readCap', locale), f.capDefault!]);
  if (f.writeCapDefault !== f.capDefault) rows.push([tr('runes.engine.writeCap', locale), f.writeCapDefault!]);
  rows.push([tr('runes.engine.avail', locale), f.avail!], [tr('runes.engine.monthly', locale), f.monthly!]);
  if (p.costPerMillionRequestsUsd > 0) rows.push([tr('runes.engine.perMillion', locale), f.perMillion!], [tr('runes.engine.at1k', locale), f.at1k!]);
  return `<table class="rn-engine"><caption>${esc(tr('runes.s.engine', locale))}</caption><tbody>${rows
    .map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${esc(v)}</td></tr>`)
    .join('')}</tbody></table>`;
}

export interface SheetRenderOptions {
  /** Heading level of the rune name: 1 on its page, 2 in the drawer. */
  level: 1 | 2;
}

/** The whole sheet; the page and the drawer show exactly this. */
export function renderSheet(id: ComponentType, sheet: RuneSheet, locale: RuneLocale, options: SheetRenderOptions): string {
  const facts = { ...engineFacts(locale), ...profileFacts(id, locale) };
  const fill = (s: string): string => inline(fillFacts(s, facts));
  const h = options.level;
  const hs = (h + 1) as 2 | 3;
  const sec = (key: string, body: string, cls = ''): string =>
    `<section class="rn-sec${cls ? ` ${cls}` : ''}" data-section="${key}"><h${hs}>${esc(tr(`runes.s.${key}`, locale))}</h${hs}>${body}</section>`;
  const list = (items: string[], tag: 'ul' | 'ol' = 'ul'): string => `<${tag}>${items.map((i) => `<li>${fill(i)}</li>`).join('')}</${tag}>`;
  const rarity = CATEGORY_RARITY[getComponentMeta(id).category];
  const use = componentUse(id, locale);
  const curses = cursesHeldBy(id);
  const head = `<header class="rn-sheet__head"><span class="rn-sock" data-rarity="${rarity}">${glyphMarkup(`rune-${id}`, 'rn-sock__glyph')}</span><div><h${h} class="rn-sheet__name" id="rn-${id}-name">${esc(runeName(id))}</h${h}><p class="rn-sheet__tag">${esc(runeTag(id, locale))}${use ? ` · ${esc(use)}` : ''}</p></div></header>`;
  const parts = [
    head,
    `<p class="rn-sheet__what" data-section="what">${fill(sheet.what)}</p>`,
    sec('problem', `<p>${fill(sheet.problem)}</p>`),
    sec('how', `${list(sheet.how, 'ol')}${renderDiagram({ ...sheet.diagram, caption: fillFacts(sheet.diagram.caption, facts) }, `rn-dg-${id}`)}`),
    `<div class="rn-pair">${sec('when', list(sheet.when))}${sec('whenNot', `${list(sheet.whenNot)}<p class="rn-cost"><b>${esc(tr('runes.s.cost', locale))}:</b> ${fill(sheet.cost)}</p>`)}</div>`,
    sheet.versus?.length
      ? sec('versus', sheet.versus.map((v) => `<div class="rn-vs"><p class="rn-vs__title">${fill(v.title)}</p><p>${fill(v.body)}</p></div>`).join(''))
      : '',
    sec('mistake', `<p>${fill(sheet.mistake)}</p>`, 'rn-sec--mistake'),
    sec('example', `<p>${fill(sheet.example)}</p>`),
    sec('game', `${sheet.game.map((p) => `<p>${fill(p)}</p>`).join('')}${engineTable(id, locale)}`, 'rn-sec--game'),
    sec('pairs', `<p class="rn-chips">${RUNE_PAIRS[id].map((p) => runeLink(p, locale)).join('')}</p>`),
    sec(
      'curses',
      curses.length
        ? `<ul class="rn-curses">${curses.map((c) => `<li><b>${esc(curseName(c, locale))}</b><span>${esc(curseCounter(c, locale))}</span></li>`).join('')}</ul>`
        : `<p class="rn-muted">${esc(tr('runes.s.cursesNone', locale))}</p>`,
    ),
    sheet.terms?.length
      ? sec(
          'terms',
          `<dl class="rn-terms">${sheet.terms
            .map((entry) => resolveRuneTerm(entry, locale))
            .map((x) => `<div${x.glossary ? ` data-glossary="${esc(x.glossary)}"` : ''}><dt>${fill(x.term)}</dt><dd>${fill(x.def)}</dd></div>`)
            .join('')}</dl>`,
        )
      : '',
  ];
  return `<article class="rn-sheet" data-rune="${id}" aria-labelledby="rn-${id}-name">${parts.join('')}</article>`;
}

/** Words the index search matches: name, use, search words of the Grimório and the one-line "what". */
export function searchText(id: ComponentType, sheet: RuneSheet, locale: RuneLocale): string {
  return normalizeSearch([runeName(id), componentUse(id, locale), sheet.what, t(`category.${getComponentMeta(id).category}`, locale)].join(' '));
}

export function renderIndex(sheets: RuneSheets, locale: RuneLocale, level: 1 | 2 = 1): string {
  const facts = engineFacts(locale);
  const hs = level + 1;
  const sections = RUNE_CATEGORY_ORDER.map((category) => {
    const ids = RUNE_IDS.filter((id) => getComponentMeta(id).category === category);
    if (ids.length === 0) return '';
    const rarity = CATEGORY_RARITY[category];
    const cards = ids
      .map(
        (id) =>
          `<li class="rn-card" data-rune="${id}" data-search="${esc(searchText(id, sheets[id], locale))}"><a href="${runePath(id, locale)}" data-rune="${id}" data-rarity="${rarity}"><span class="rn-sock" data-rarity="${rarity}">${glyphMarkup(`rune-${id}`, 'rn-sock__glyph')}</span><span class="rn-card__body"><span class="rn-card__name">${esc(runeName(id))}</span><span class="rn-card__what">${inline(fillFacts(sheets[id].what, facts))}</span></span></a></li>`,
      )
      .join('');
    return `<section class="rn-school" data-category="${category}" aria-labelledby="rn-school-${category}"><h${hs} id="rn-school-${category}"><span>${esc(t(`category.${category}`, locale))}</span><span class="rn-rarity" data-rarity="${rarity}">${esc(t(`rarity.${rarity}`, locale))}</span></h${hs}><ul class="rn-cards">${cards}</ul></section>`;
  }).join('');
  return `<div class="rn-search"><label for="rn-q">${esc(tr('runes.search.label', locale))}</label><input id="rn-q" type="search" autocomplete="off" spellcheck="false" placeholder="${esc(tr('runes.search.placeholder', locale))}" data-testid="runes-search" /><p class="rn-search__count" aria-live="polite" data-count data-template="${esc(tr('runes.search.count', locale))}" data-total="${RUNE_IDS.length}"></p></div><p class="rn-search__empty" data-empty hidden>${esc(tr('runes.search.empty', locale))}</p>${sections}`;
}

export interface RunePage {
  id: ComponentType | null;
  locale: RuneLocale;
}

function pathOf(page: RunePage, locale = page.locale): string {
  return page.id ? runePath(page.id, locale) : RUNES_INDEX_PATH[locale];
}

function header(page: RunePage): string {
  const { locale } = page;
  const alt = other(locale);
  const home = locale === 'en' ? '/en' : '/';
  return `<a class="pg-skip" href="#conteudo">${locale === 'en' ? 'Skip to content' : 'Pular para o conteúdo'}</a>
<header class="pg-top">
<a class="pg-brand" href="${home}"><img src="/brand/logo-horizontal-compacto.svg" alt="Systems Grimoire" width="144" height="32" /></a>
<nav class="pg-top__nav" aria-label="Systems Grimoire"><a class="pg-top__lang" href="${RUNES_INDEX_PATH[locale]}"${page.id ? '' : ' aria-current="page"'}>${esc(tr('runes.nav', locale))}</a><a class="pg-top__play" href="/play">${locale === 'en' ? 'Play' : 'Jogar'}</a><a class="pg-top__lang" href="${pathOf(page, alt)}" hreflang="${alt}" lang="${alt}">${alt === 'en' ? 'English' : 'Português'}</a>${paletteButtonMarkup(`aria-label="${esc(tr('palettePicker.button', locale))}" title="${esc(tr('palettePicker.button', locale))}"`)}</nav>
</header>`;
}

function footer(locale: RuneLocale): string {
  const legal = locale === 'en'
    ? [['/en/terms', 'Terms of use'], ['/en/privacy', 'Privacy'], ['/en/status', 'Status']]
    : [['/termos', 'Termos de uso'], ['/privacidade', 'Privacidade'], ['/status', 'Status']];
  return `<footer class="pg-foot"><nav aria-label="${esc(tr('runes.nav', locale))}"><a class="pg-link" href="${RUNES_INDEX_PATH[locale]}">${esc(tr('runes.footer', locale))}</a>${legal
    .map(([href, label]) => `<a class="pg-link" href="${href}">${label}</a>`)
    .join('')}</nav></footer>`;
}

function neighbours(id: ComponentType, locale: RuneLocale): string {
  const i = RUNE_IDS.indexOf(id);
  const prev = RUNE_IDS[(i - 1 + RUNE_IDS.length) % RUNE_IDS.length]!;
  const next = RUNE_IDS[(i + 1) % RUNE_IDS.length]!;
  return `<nav class="rn-nav" aria-label="${esc(tr('runes.nav', locale))}"><a class="pg-link" href="${runePath(prev, locale)}" rel="prev">← ${esc(tr('runes.prev', locale))}: ${esc(runeName(prev))}</a><a class="pg-link" href="${runePath(next, locale)}" rel="next">${esc(tr('runes.next', locale))}: ${esc(runeName(next))} →</a></nav>`;
}

export function renderRunesBody(page: RunePage, sheets: RuneSheets): string {
  const { locale, id } = page;
  const main = id
    ? `<main id="conteudo" class="rn-main" data-runes-page="sheet"><p class="rn-crumb"><a class="pg-link" href="${RUNES_INDEX_PATH[locale]}" data-testid="runes-back">← ${esc(tr('runes.back', locale))}</a></p>${renderSheet(id, sheets[id], locale, { level: 1 })}<p class="rn-cta"><a class="pg-btn" href="${SANDBOX_URL}">${esc(tr('runes.play', locale))}</a></p>${neighbours(id, locale)}</main>`
    : `<main id="conteudo" class="rn-main" data-runes-page="index"><h1>${esc(tr('runes.index.h1', locale))}</h1><p class="pg-lead">${esc(tr('runes.index.lead', locale))}</p><p class="rn-muted">${esc(tr('runes.index.howto', locale))}</p>${renderIndex(sheets, locale)}</main>`;
  return `${header(page)}\n${main}\n${footer(locale)}`;
}

function description(page: RunePage, sheets: RuneSheets): string {
  if (!page.id) return tr('runes.index.description', page.locale, { n: RUNE_IDS.length });
  const what = fillFacts(sheets[page.id].what, engineFacts(page.locale));
  return what.length > 158 ? `${what.slice(0, 155).replace(/\s+\S*$/, '')}…` : what;
}

export function renderRunesHead(page: RunePage, sheets: RuneSheets): string {
  const title = page.id ? tr('runes.sheet.title', page.locale, { name: runeName(page.id) }) : tr('runes.index.title', page.locale);
  const url = `${SITE_ORIGIN}${pathOf(page)}`;
  const desc = description(page, sheets);
  return [
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(desc)}" />`,
    `<link rel="canonical" href="${url}" />`,
    `<link rel="alternate" hreflang="pt-BR" href="${SITE_ORIGIN}${pathOf(page, 'pt-BR')}" />`,
    `<link rel="alternate" hreflang="en" href="${SITE_ORIGIN}${pathOf(page, 'en')}" />`,
    `<meta property="og:type" content="article" />`,
    `<meta property="og:title" content="${esc(title)}" />`,
    `<meta property="og:description" content="${esc(desc)}" />`,
    `<meta property="og:url" content="${url}" />`,
    `<meta property="og:image" content="${SITE_ORIGIN}/${page.locale === 'en' ? 'og-image-en.png' : 'og-image.png'}" />`,
  ].join('\n    ');
}

/** Fills `<!--runes:head-->` and `<!--runes:body-->` of runas.html for one page. */
export function applyRunesTemplate(html: string, page: RunePage, sheets: RuneSheets): string {
  return html
    .replace(/<html lang="[^"]*"/, `<html lang="${page.locale}"`)
    .replace(/<!--runes:head-->[\s\S]*?<!--\/runes:head-->|<!--runes:head-->/, `<!--runes:head-->${renderRunesHead(page, sheets)}<!--/runes:head-->`)
    .replace(/<!--runes:body-->[\s\S]*?<!--\/runes:body-->|<!--runes:body-->/, `<!--runes:body-->${renderRunesBody(page, sheets)}<!--/runes:body-->`);
}

/** Static sitemap: landing, legal pages and every rune page in both languages. */
export function renderSitemap(): string {
  const paths = ['/', '/en', '/termos', '/en/terms', '/privacidade', '/en/privacy', RUNES_INDEX_PATH['pt-BR'], RUNES_INDEX_PATH.en];
  for (const id of RUNE_IDS) paths.push(runePath(id, 'pt-BR'), runePath(id, 'en'));
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${paths.map((p) => `  <url><loc>${SITE_ORIGIN}${p}</loc></url>`).join('\n')}\n</urlset>\n`;
}

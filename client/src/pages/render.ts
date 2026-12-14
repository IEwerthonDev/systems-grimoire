import { CHROME, LEGAL_UPDATED, PAGE_PATHS, PAGES, REPO_URL, STATUS_COPY, type PageId, type PageLocale } from './copy';
import { paletteButtonMarkup } from '../ui/palette-button';

export const SITE_ORIGIN = 'https://systems-grimoire.vercel.app';
export const STATUS_ROWS = ['api', 'kv', 'auth', 'judge', 'leaderboard'] as const;

const escapeAttr = (s: string): string => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const other = (locale: PageLocale): PageLocale => (locale === 'en' ? 'pt-BR' : 'en');
const homeOf = (locale: PageLocale): string => (locale === 'en' ? '/en' : '/');

function header(id: PageId, locale: PageLocale): string {
  const c = CHROME[locale];
  const alt = other(locale);
  const langLink =
    id === 'notFound'
      ? `<button type="button" class="pg-top__lang" data-swap-lang lang="${alt}">${CHROME[alt].switchLang}</button>`
      : `<a class="pg-top__lang" href="${PAGE_PATHS[id][alt]}" hreflang="${alt}" lang="${alt}" aria-label="${escapeAttr(c.switchLangLabel)}">${c.switchLang}</a>`;
  return `<a class="pg-skip" href="#conteudo">${c.skip}</a>
<header class="pg-top">
<a class="pg-brand" href="${homeOf(locale)}" data-home><img src="/brand/logo-horizontal-compacto.svg" alt="Systems Grimoire" width="144" height="32" /></a>
<nav class="pg-top__nav" aria-label="Systems Grimoire"><a class="pg-top__play" href="/play">${c.play}</a>${langLink}${paletteButtonMarkup(`aria-label="${escapeAttr(c.palette)}" title="${escapeAttr(c.palette)}"`)}</nav>
</header>`;
}

function footer(locale: PageLocale, withDate: boolean): string {
  const c = CHROME[locale];
  const date = withDate ? `<p class="pg-foot__date"><time datetime="${LEGAL_UPDATED}">${c.updated}</time></p>` : '';
  return `<footer class="pg-foot">${date}<nav aria-label="${escapeAttr(c.terms)}">
<a class="pg-link" href="${PAGE_PATHS.terms[locale]}">${c.terms}</a>
<a class="pg-link" href="${PAGE_PATHS.privacy[locale]}">${c.privacy}</a>
<a class="pg-link" href="${PAGE_PATHS.status[locale]}">${c.status}</a>
<a class="pg-link" href="${REPO_URL}" rel="noopener" target="_blank">${c.code}</a>
</nav></footer>`;
}

function documentBody(id: 'terms' | 'privacy', locale: PageLocale): string {
  const p = PAGES[id][locale];
  const para = (t: string): string => `<p>${t}</p>`;
  const sections = p.sections
    .map((s) => {
      const paras = s.p ?? [];
      const list = s.ul ? `<ul>${s.ul.map((t) => `<li>${t}</li>`).join('')}</ul>` : '';
      const intro = paras[0]?.endsWith(':') ? paras[0] : null;
      const after = intro ? paras.slice(1) : paras;
      return `<section><h2>${s.h}</h2>${intro ? para(intro) : ''}${list}${after.map(para).join('')}</section>`;
    })
    .join('\n');
  return `<main id="conteudo" class="pg-doc"><h1>${p.h1}</h1><p class="pg-lead">${p.lead}</p>\n${sections}</main>`;
}

function statusBody(locale: PageLocale): string {
  const p = PAGES.status[locale];
  const s = STATUS_COPY[locale];
  const rows = STATUS_ROWS.map(
    (row) =>
      `<li class="pg-status__row" data-row="${row}" data-state="checking"><span class="pg-status__name">${s[row]}</span><span class="pg-status__value"><span class="pg-status__dot" aria-hidden="true"></span><span data-value>${s.checking}</span></span></li>`,
  ).join('');
  return `<main id="conteudo" class="pg-doc pg-doc--status" data-status data-locale="${locale}">
<h1>${p.h1}</h1><p class="pg-lead">${p.lead}</p>
<p class="pg-status__summary" role="status" aria-live="polite" data-summary>${s.checking}</p>
<ul class="pg-status">${rows}</ul>
<div class="pg-status__actions"><button type="button" class="pg-btn" data-recheck>${s.check}</button><span class="pg-status__time" data-time></span></div>
</main>`;
}

function notFoundBody(): string {
  const block = (locale: PageLocale): string => {
    const p = PAGES.notFound[locale];
    const c = CHROME[locale];
    return `<div class="pg-nf__copy" data-lang="${locale}" lang="${locale}"${locale === 'en' ? ' hidden' : ''}>
<h1>${p.h1}</h1><p class="pg-lead">${p.lead}</p>
<p class="pg-nf__code"><span class="pg-mono">404</span></p>
<div class="pg-nf__actions"><a class="pg-btn" href="${homeOf(locale)}">${c.home}</a><a class="pg-link" href="/play">${c.play}</a><a class="pg-link" href="${PAGE_PATHS.status[locale]}">${c.status}</a></div>
</div>`;
  };
  return `<main id="conteudo" class="pg-nf"><img class="pg-nf__seal" src="/brand/selo.svg" alt="" width="160" height="160" />${block('pt-BR')}${block('en')}</main>`;
}

export function renderPageBody(id: PageId, locale: PageLocale): string {
  if (id === 'notFound') return `${header(id, locale)}\n${notFoundBody()}\n${footer(locale, false)}`;
  const main = id === 'status' ? statusBody(locale) : documentBody(id, locale);
  return `${header(id, locale)}\n${main}\n${footer(locale, id !== 'status')}`;
}

export function renderPageHead(id: PageId, locale: PageLocale): string {
  const p = PAGES[id][locale];
  const tags = [`<title>${p.title}</title>`, `<meta name="description" content="${escapeAttr(p.description)}" />`];
  if (id === 'notFound') {
    tags.push('<meta name="robots" content="noindex" />');
  } else {
    const url = `${SITE_ORIGIN}${PAGE_PATHS[id][locale]}`;
    tags.push(
      `<link rel="canonical" href="${url}" />`,
      `<link rel="alternate" hreflang="pt-BR" href="${SITE_ORIGIN}${PAGE_PATHS[id]['pt-BR']}" />`,
      `<link rel="alternate" hreflang="en" href="${SITE_ORIGIN}${PAGE_PATHS[id].en}" />`,
    );
    if (id === 'status') tags.push('<meta name="robots" content="noindex" />');
  }
  return tags.join('\n    ');
}

/** Troca os marcadores do HTML de entrada (`<!--page:head-->`, `<!--page:body-->`) pela página no idioma pedido. */
export function applyPageTemplate(html: string, id: PageId, locale: PageLocale): string {
  return html
    .replace(/<html lang="[^"]*"/, `<html lang="${locale}"`)
    .replace(/<!--page:head-->[\s\S]*?<!--\/page:head-->|<!--page:head-->/, `<!--page:head-->${renderPageHead(id, locale)}<!--/page:head-->`)
    .replace(/<!--page:body-->[\s\S]*?<!--\/page:body-->|<!--page:body-->/, `<!--page:body-->${renderPageBody(id, locale)}<!--/page:body-->`);
}

export function pageIdOfHtml(html: string): PageId | null {
  const id = html.match(/<body[^>]*data-page="([a-zA-Z]+)"/)?.[1];
  return id === 'terms' || id === 'privacy' || id === 'status' || id === 'notFound' ? id : null;
}

import type { SharedDesign } from '@sdq/shared';
import { shareDescription, shareTitle } from './card-layout';
import { escapeXml } from './card-svg';

export const SHARE_OPEN_SCRIPT = '/share-open.js';

/** Onde o app abre o desenho em modo só-leitura. */
export function readOnlyPath(slug: string): string {
  return `/play?d=${encodeURIComponent(slug)}`;
}

export function pagePath(slug: string): string {
  return `/d/${encodeURIComponent(slug)}`;
}

/**
 * Versão da arte da prévia (AD-143). O X e a CDN guardam a imagem pela URL (`immutable`), então arte nova pede URL
 * nova: as metas apontam para `/d/<slug>/og-v<N>.png`. `/d/<slug>/og.png` continua servindo (links já colados).
 */
export const OG_IMAGE_VERSION = 3;

export function imagePath(slug: string): string {
  return `/d/${encodeURIComponent(slug)}/og-v${OG_IMAGE_VERSION}.png`;
}

const esc = escapeXml;

const PAGE_STYLE =
  'body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0a0810;color:#ede8f1;font:18px/1.5 system-ui,sans-serif;text-align:center;padding:24px;box-sizing:border-box}' +
  'h1{font-size:28px;margin:0 0 8px}p{color:#b7aec2;margin:0 0 24px}' +
  'a{display:inline-block;min-height:44px;line-height:44px;padding:0 24px;border-radius:8px;background:#ede8f1;color:#0a0810;font-weight:700;text-decoration:none}';

/**
 * HTML de `/d/<slug>`: as metas Open Graph/Twitter para quem só lê o HTML (X, WhatsApp, Discord…) e,
 * para o navegador, `/share-open.js` (mesma origem, passa na CSP) troca a página pelo app em
 * `/play?d=<slug>`. Robôs de prévia não rodam JS, então todos recebem o mesmo HTML e a CDN pode guardá-lo.
 */
export function renderSharePage(design: SharedDesign, slug: string, origin: string): string {
  const lang = design.lang ?? 'pt-BR';
  const title = `${shareTitle(design)} · Systems Grimoire`;
  const description = shareDescription(design);
  const url = `${origin}${pagePath(slug)}`;
  const image = `${origin}${imagePath(slug)}`;
  const open = readOnlyPath(slug);
  const cta = lang === 'en' ? 'Open the design' : 'Abrir o desenho';
  const metas: Array<[string, string, string]> = [
    ['name', 'description', description],
    ['property', 'og:type', 'website'],
    ['property', 'og:site_name', 'Systems Grimoire'],
    ['property', 'og:title', title],
    ['property', 'og:description', description],
    ['property', 'og:url', url],
    ['property', 'og:image', image],
    ['property', 'og:image:secure_url', image],
    ['property', 'og:image:type', 'image/png'],
    ['property', 'og:image:width', '1200'],
    ['property', 'og:image:height', '630'],
    ['property', 'og:image:alt', description],
    ['property', 'og:locale', lang === 'en' ? 'en_US' : 'pt_BR'],
    ['name', 'twitter:card', 'summary_large_image'],
    ['name', 'twitter:title', title],
    ['name', 'twitter:description', description],
    ['name', 'twitter:image', image],
    ['name', 'sg-open', open],
  ];
  return [
    '<!DOCTYPE html>',
    `<html lang="${lang}">`,
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${esc(title)}</title>`,
    `<link rel="canonical" href="${esc(url)}">`,
    ...metas.map(([attr, key, value]) => `<meta ${attr}="${key}" content="${esc(value)}">`),
    `<style>${PAGE_STYLE}</style>`,
    `<script src="${SHARE_OPEN_SCRIPT}"></script>`,
    '</head>',
    '<body>',
    `<main><h1>${esc(shareTitle(design))}</h1><p>${esc(description)}</p><a href="${esc(open)}">${cta}</a></main>`,
    '</body>',
    '</html>',
  ].join('\n');
}

/** Slug que não existe: página amigável (404) com caminho de volta ao jogo. */
export function renderNotFoundPage(lang: 'pt-BR' | 'en'): string {
  const copy =
    lang === 'en'
      ? { title: 'Design not found', body: 'This link does not point to any published design. Check the address or draw your own.', cta: 'Open the game' }
      : { title: 'Desenho não encontrado', body: 'Este link não aponta para nenhum desenho publicado. Confira o endereço ou desenhe o seu.', cta: 'Abrir o jogo' };
  return [
    '<!DOCTYPE html>',
    `<html lang="${lang}">`,
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta name="robots" content="noindex">',
    `<title>${copy.title} · Systems Grimoire</title>`,
    `<style>${PAGE_STYLE}</style>`,
    '</head>',
    '<body>',
    `<main><h1>${copy.title}</h1><p>${copy.body}</p><a href="/play">${copy.cta}</a></main>`,
    '</body>',
    '</html>',
  ].join('\n');
}

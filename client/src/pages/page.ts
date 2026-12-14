import './pages.css';
import { STATUS_COPY, type PageLocale } from './copy';
import { runStatusChecks, statusText } from './status-checks';
import { notFoundLocale } from './locale';
import { injectWebMetrics } from '../analytics/web-metrics';
import { bindPaletteButton, setPaletteButtonLabel } from '../ui/palette-button';
import { CHROME } from './copy';

const LOCALE_KEY = 'sdq-locale';

function storedLocale(): string | null {
  try {
    return localStorage.getItem(LOCALE_KEY);
  } catch {
    return null;
  }
}

function showNotFoundLocale(locale: PageLocale): void {
  document.documentElement.lang = locale;
  for (const el of document.querySelectorAll<HTMLElement>('[data-lang]')) el.hidden = el.dataset.lang !== locale;
  const swap = document.querySelector<HTMLButtonElement>('[data-swap-lang]');
  if (swap) {
    const alt: PageLocale = locale === 'en' ? 'pt-BR' : 'en';
    swap.textContent = alt === 'en' ? 'English' : 'Português';
    swap.lang = alt;
    swap.onclick = () => showNotFoundLocale(alt);
  }
  const palette = document.querySelector<HTMLElement>('[data-palette-open]');
  if (palette) setPaletteButtonLabel(palette, CHROME[locale].palette);
  const home = document.querySelector<HTMLAnchorElement>('[data-home]');
  if (home) home.href = locale === 'en' ? '/en' : '/';
  document.title = locale === 'en' ? 'Page not found · Systems Grimoire' : 'Página não encontrada · Systems Grimoire';
}

async function refreshStatus(root: HTMLElement): Promise<void> {
  const locale: PageLocale = root.dataset.locale === 'en' ? 'en' : 'pt-BR';
  const s = STATUS_COPY[locale];
  const button = root.querySelector<HTMLButtonElement>('[data-recheck]');
  const summary = root.querySelector<HTMLElement>('[data-summary]');
  if (button) button.disabled = true;
  if (summary) summary.textContent = s.checking;
  const result = await runStatusChecks();
  for (const row of result.rows) {
    const el = root.querySelector<HTMLElement>(`[data-row="${row.id}"]`);
    if (!el) continue;
    el.dataset.state = row.state;
    const value = el.querySelector<HTMLElement>('[data-value]');
    if (value) value.textContent = statusText(locale, row.value);
  }
  if (summary) summary.textContent = result.allOk ? s.allOk : s.someDown;
  const time = root.querySelector<HTMLElement>('[data-time]');
  if (time) {
    const hhmm = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(new Date());
    time.textContent = s.checkedAt.replace('{time}', hhmm);
  }
  if (button) button.disabled = false;
}

const page = document.body.dataset.page;
if (page === 'notFound') {
  showNotFoundLocale(notFoundLocale(location.pathname, storedLocale(), navigator.language));
}
const status = document.querySelector<HTMLElement>('[data-status]');
if (status) {
  void refreshStatus(status);
  status.querySelector('[data-recheck]')?.addEventListener('click', () => void refreshStatus(status));
}
/* AD-148: o botão da paleta do topo; o seletor vem sob demanda no primeiro uso */
for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-palette-open]')) {
  bindPaletteButton(btn, { locale: () => document.documentElement.lang });
}
injectWebMetrics();

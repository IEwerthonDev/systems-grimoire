import '../pages/pages.css';
import './runes.css';
import { injectWebMetrics } from '../analytics/web-metrics';
import { bindRuneSearch } from './search';
import { bindPaletteButton } from '../ui/palette-button';

if (typeof document !== 'undefined' && document.body?.dataset.page === 'runes') {
  bindRuneSearch();
  /* AD-148: o botão da paleta do topo; o seletor vem sob demanda no primeiro uso */
  for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-palette-open]')) {
    bindPaletteButton(btn, { locale: () => document.documentElement.lang });
  }
  injectWebMetrics();
}

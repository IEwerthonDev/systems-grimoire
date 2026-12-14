import { getComponentMeta, type ArchitectureGraph } from '@sdq/shared';
import { getLocale } from '../i18n/locale';
import { t, tReplace } from '../i18n/t';
import { uiIcon } from '../theme/runes';
import { importInfra, type ImportWarning, type InfraImportResult } from './infra-import';

export interface ImportDialogOptions {
  /** O desenho atual tem peças: o aviso de que o import substitui aparece. */
  hasDrawing: boolean;
  onApply(graph: ArchitectureGraph, pieces: number): void;
  onClose?(): void;
}

export interface ImportDialog {
  root: HTMLElement;
  close(): void;
}

function injectStyles(): void {
  if (document.getElementById('sdq-import-styles')) return;
  const style = document.createElement('style');
  style.id = 'sdq-import-styles';
  style.textContent = `
    .sdq-import { position: fixed; inset: 0; z-index: 60; display: grid; place-items: start center; overflow-y: auto; padding: 40px 16px; background: color-mix(in srgb, var(--g-abyss) 78%, transparent); font-family: var(--g-font-body); color: var(--g-bone); }
    .sdq-import__card { width: min(760px, 100%); padding: 24px; background: var(--g-crypt); border: 1px solid var(--g-line-rune); border-radius: var(--g-r-panel); box-shadow: var(--g-float); display: grid; gap: 12px; }
    .sdq-import__card[data-drop="true"] { border-style: dashed; border-color: var(--g-arcane); }
    .sdq-import__head { display: flex; align-items: flex-start; gap: 12px; }
    .sdq-import__head h2 { flex: 1; margin: 0; font: 700 26px/1.15 var(--g-font-display); }
    .sdq-import__close { width: var(--g-touch); height: var(--g-touch); display: grid; place-items: center; background: none; border: 1px solid transparent; border-radius: var(--g-r-ctl); color: var(--g-ash); cursor: pointer; }
    .sdq-import__close:hover { color: var(--g-bone); background: var(--g-stone); border-color: var(--g-line-iron); }
    .sdq-import__close svg { width: 20px; height: 20px; }
    .sdq-import__intro, .sdq-import__note { margin: 0; font-size: 14px; line-height: 1.5; color: var(--g-ash); }
    .sdq-import__text { width: 100%; min-height: 200px; box-sizing: border-box; resize: vertical; padding: 10px 12px; font: 13px/1.5 var(--g-font-mono); color: var(--g-bone); background: var(--g-abyss); border: 1px solid var(--g-line-iron); border-radius: var(--g-r-ctl); }
    .sdq-import__text:focus-visible { outline: 2px solid var(--g-arcane); outline-offset: 1px; }
    .sdq-import__row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .sdq-import__row .sdq-btn { min-height: 44px; }
    .sdq-import__file { position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none; }
    .sdq-import__preview { margin: 0; padding: 12px; background: var(--g-stone); border-radius: var(--g-r-panel); font-size: 14px; }
    .sdq-import__preview h3 { margin: 0 0 8px; font: 700 15px var(--g-font-body); }
    .sdq-import__preview ul { margin: 0; padding: 0 0 0 18px; display: grid; gap: 4px; max-height: 220px; overflow-y: auto; }
    .sdq-import__preview small { color: var(--g-dust); font: 500 12px var(--g-font-mono); }
    .sdq-import__warn { color: var(--g-warn); }
    .sdq-import__error { margin: 0; color: var(--g-hot); font-size: 14px; }
    @media (max-width: 640px) {
      .sdq-import { padding: 0; }
      .sdq-import__card { min-height: 100dvh; border: 0; border-radius: 0; padding: 16px 12px 32px; }
    }
  `;
  document.head.append(style);
}

function warningText(w: ImportWarning): string {
  if (w.code === 'truncated') return tReplace('infraImport.warn.truncated', { kept: w.kept, total: w.total });
  if (w.code === 'autoscale') return tReplace('infraImport.warn.autoscale', { name: w.label, max: w.max });
  return tReplace(`infraImport.warn.${w.code}`, { name: w.label });
}

/** Janela do import (AD-173): colar ou soltar o YAML, ver o que vira cada peça e montar no canvas. */
export function mountImportDialog(opts: ImportDialogOptions): ImportDialog {
  injectStyles();
  const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const root = document.createElement('div');
  root.className = 'sdq-import';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-labelledby', 'sdq-import-title');
  root.setAttribute('data-testid', 'import-yaml-dialog');
  const card = document.createElement('div');
  card.className = 'sdq-import__card';

  const head = document.createElement('div');
  head.className = 'sdq-import__head';
  const h2 = document.createElement('h2');
  h2.id = 'sdq-import-title';
  h2.textContent = t('infraImport.title');
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'sdq-import__close';
  closeBtn.setAttribute('aria-label', t('infraImport.close'));
  closeBtn.append(uiIcon('close'));
  head.append(h2, closeBtn);

  const intro = document.createElement('p');
  intro.className = 'sdq-import__intro';
  intro.id = 'sdq-import-intro';
  intro.textContent = t('infraImport.intro');

  const text = document.createElement('textarea');
  text.className = 'sdq-import__text';
  text.setAttribute('data-testid', 'import-yaml-text');
  text.setAttribute('aria-label', t('infraImport.field'));
  text.setAttribute('aria-describedby', 'sdq-import-intro');
  text.placeholder = t('infraImport.placeholder');
  text.spellcheck = false;

  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = '.yml,.yaml,text/yaml,application/yaml,text/plain';
  fileInput.className = 'sdq-import__file';
  fileInput.tabIndex = -1;
  fileInput.setAttribute('data-testid', 'import-yaml-file');
  const fileBtn = document.createElement('button');
  fileBtn.type = 'button';
  fileBtn.className = 'sdq-btn';
  fileBtn.textContent = t('infraImport.file');

  const preview = document.createElement('div');
  preview.className = 'sdq-import__preview';
  preview.setAttribute('data-testid', 'import-yaml-preview');
  preview.setAttribute('aria-live', 'polite');
  preview.hidden = true;
  const error = document.createElement('p');
  error.className = 'sdq-import__error';
  error.setAttribute('data-testid', 'import-yaml-error');
  error.setAttribute('role', 'alert');
  error.hidden = true;

  const note = document.createElement('p');
  note.className = 'sdq-import__note';
  note.textContent = t('infraImport.replace');
  note.hidden = !opts.hasDrawing;

  const apply = document.createElement('button');
  apply.type = 'button';
  apply.className = 'sdq-btn sdq-btn--primary';
  apply.setAttribute('data-testid', 'import-yaml-apply');
  apply.textContent = t('infraImport.apply');
  apply.disabled = true;
  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.className = 'sdq-btn';
  cancel.textContent = t('infraImport.cancel');

  const fileRow = document.createElement('div');
  fileRow.className = 'sdq-import__row';
  fileRow.append(fileBtn, fileInput);
  const actions = document.createElement('div');
  actions.className = 'sdq-import__row';
  actions.append(apply, cancel);
  card.append(head, intro, text, fileRow, error, preview, note, actions);
  root.append(card);
  document.body.append(root);

  let result: InfraImportResult | null = null;
  const render = (): void => {
    const value = text.value;
    result = value.trim() ? importInfra(value, getLocale()) : null;
    apply.disabled = !result?.ok;
    error.hidden = true;
    preview.hidden = true;
    if (!result) return;
    if (!result.ok) {
      error.hidden = false;
      error.textContent = tReplace(`infraImport.error.${result.error}`, { line: result.line ?? 0 });
      return;
    }
    preview.hidden = false;
    const h3 = document.createElement('h3');
    h3.textContent = tReplace(`infraImport.summary.${result.format}`, { n: result.graph.nodes.length, m: result.graph.edges.length });
    const list = document.createElement('ul');
    for (const p of result.pieces) {
      const li = document.createElement('li');
      li.dataset.type = p.type;
      const replicas = p.replicas > 1 ? ` ×${p.replicas}` : '';
      const small = document.createElement('small');
      small.textContent = ` · ${t(`infraImport.reason.${p.reason}`)}`;
      li.append(`${tReplace('infraImport.piece', { name: p.label, rune: getComponentMeta(p.type).label })}${replicas}`, small);
      list.append(li);
    }
    for (const w of result.warnings) {
      const li = document.createElement('li');
      li.className = 'sdq-import__warn';
      li.setAttribute('data-testid', 'import-yaml-warning');
      li.textContent = warningText(w);
      list.append(li);
    }
    preview.replaceChildren(h3, list);
  };
  let timer: ReturnType<typeof setTimeout> | null = null;
  text.addEventListener('input', () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(render, 150);
  });

  const readFile = (file: File | undefined): void => {
    if (!file) return;
    file.text().then(
      (content) => {
        text.value = content;
        render();
      },
      () => {
        error.hidden = false;
        error.textContent = t('infraImport.error.read');
      },
    );
  };
  fileBtn.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => readFile(fileInput.files?.[0]));
  card.addEventListener('dragover', (ev) => {
    if (!ev.dataTransfer?.types.includes('Files')) return;
    ev.preventDefault();
    card.dataset.drop = 'true';
  });
  card.addEventListener('dragleave', () => delete card.dataset.drop);
  card.addEventListener('drop', (ev) => {
    if (!ev.dataTransfer?.files.length) return;
    ev.preventDefault();
    delete card.dataset.drop;
    readFile(ev.dataTransfer.files[0]);
  });

  const onKey = (ev: KeyboardEvent): void => {
    if (ev.key === 'Escape') {
      ev.preventDefault();
      ev.stopPropagation();
      close();
    }
  };
  const close = (): void => {
    if (timer) clearTimeout(timer);
    document.removeEventListener('keydown', onKey, true);
    root.remove();
    previousFocus?.focus();
    opts.onClose?.();
  };
  apply.addEventListener('click', () => {
    if (timer) {
      clearTimeout(timer);
      render();
    }
    if (!result?.ok) return;
    const { graph } = result;
    close();
    opts.onApply(graph, graph.nodes.length);
  });
  closeBtn.addEventListener('click', close);
  cancel.addEventListener('click', close);
  root.addEventListener('click', (ev) => {
    if (ev.target === root) close();
  });
  document.addEventListener('keydown', onKey, true);
  text.focus();
  return { root, close };
}

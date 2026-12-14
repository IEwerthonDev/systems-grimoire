/**
 * Resposta falada (AD-177): Web Speech API (`SpeechRecognition`, com prefixo `webkit` no Chrome e no Safari). Onde não
 * existe (Firefox, navegador embutido), o botão de microfone nem aparece e a resposta é por texto.
 */
interface RecognitionResultList {
  length: number;
  [index: number]: { isFinal: boolean; 0: { transcript: string } };
}

interface RecognitionEvent {
  resultIndex: number;
  results: RecognitionResultList;
}

export interface RecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

type RecognitionCtor = new () => RecognitionLike;

export function recognitionCtor(win: unknown = typeof window === 'undefined' ? undefined : window): RecognitionCtor | null {
  const w = win as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor } | undefined;
  return w?.SpeechRecognition ?? w?.webkitSpeechRecognition ?? null;
}

export function speechSupported(win?: unknown): boolean {
  return recognitionCtor(win) !== null;
}

export interface Dictation {
  stop(): void;
}

export interface DictationOptions {
  locale: 'pt-BR' | 'en';
  /** Texto até agora (final + o pedaço ainda provisório). */
  onText(text: string): void;
  onEnd(reason: 'stopped' | 'denied' | 'error'): void;
  ctor?: RecognitionCtor | null;
}

/** Começa a ouvir; o texto vai saindo em `onText` e o jogador pode corrigir no campo antes de enviar. */
export function startDictation(opts: DictationOptions): Dictation | null {
  const Ctor = opts.ctor === undefined ? recognitionCtor() : opts.ctor;
  if (!Ctor) return null;
  let rec: RecognitionLike;
  try {
    rec = new Ctor();
  } catch {
    return null;
  }
  rec.lang = opts.locale === 'en' ? 'en-US' : 'pt-BR';
  rec.continuous = true;
  rec.interimResults = true;
  let finalText = '';
  let reason: 'stopped' | 'denied' | 'error' = 'stopped';
  rec.onresult = (e) => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i += 1) {
      const r = e.results[i]!;
      if (r.isFinal) finalText = `${finalText} ${r[0].transcript}`.trim();
      else interim = `${interim} ${r[0].transcript}`;
    }
    opts.onText(`${finalText} ${interim}`.replace(/\s+/g, ' ').trim());
  };
  rec.onerror = (e) => {
    reason = e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'denied' : e.error === 'no-speech' || e.error === 'aborted' ? 'stopped' : 'error';
  };
  rec.onend = () => opts.onEnd(reason);
  try {
    rec.start();
  } catch {
    return null;
  }
  return {
    stop: () => {
      try {
        rec.stop();
      } catch {
        opts.onEnd('stopped');
      }
    },
  };
}

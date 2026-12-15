import type { MentorInput, MentorResult } from '@sdq/shared';
import { analyzeTopology, buildMentorPrompt } from '@sdq/shared';

type Reply = { title: string; body: string };

/** Every balanced {...} block in the text, string-aware (braces inside strings are ignored). */
function jsonObjectCandidates(text: string): string[] {
  const out: string[] = [];
  for (let i = text.indexOf('{'); i >= 0 && out.length < 8; i = text.indexOf('{', i + 1)) {
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let j = i; j < text.length; j += 1) {
      const ch = text[j];
      if (inString) {
        if (escaped) escaped = false;
        else if (ch === '\\') escaped = true;
        else if (ch === '"') inString = false;
        continue;
      }
      if (ch === '"') inString = true;
      else if (ch === '{') depth += 1;
      else if (ch === '}') {
        depth -= 1;
        if (depth === 0) {
          out.push(text.slice(i, j + 1));
          break;
        }
      }
    }
  }
  return out;
}

function tryParseObject(raw: string): { title?: unknown; body?: unknown } | null {
  const attempts = [raw, raw.replace(/\r?\n/g, '\\n'), raw.replace(/[\u201c\u201d]/g, '"')];
  for (const attempt of attempts) {
    try {
      let value: unknown = JSON.parse(attempt);
      if (typeof value === 'string') value = JSON.parse(value);
      if (value && typeof value === 'object') return value as { title?: unknown; body?: unknown };
    } catch {
      /* try next */
    }
  }
  return null;
}

/** Turns literal escape sequences (\\n, \\t, \\") that some models leave in the text into real characters. */
function unescapeLiteral(text: string): string {
  return text
    .replace(/\\r\\n|\\n/g, '\n')
    .replace(/\\t/g, '  ')
    .replace(/\\"/g, '"')
    .replace(/\\\\/g, '\\');
}

function fieldByRegex(text: string, key: string): string | null {
  const m = text.match(new RegExp(`"${key}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"`, 's'));
  return m ? unescapeLiteral(m[1]!) : null;
}

/** First JSON object in a model reply (bare, in a ```json fence or wrapped in prose); null when there is none. */
export function parseJsonReply(text: string): Record<string, unknown> | null {
  const trimmed = text.trim();
  const fences = [...trimmed.matchAll(/```(?:json|JSON)?\s*([\s\S]*?)```/g)].map((m) => m[1]!.trim());
  for (const source of [...fences, trimmed]) {
    for (const candidate of [source, ...jsonObjectCandidates(source)]) {
      const parsed = tryParseObject(candidate);
      if (parsed && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
    }
  }
  return null;
}

/**
 * Tolerant parser for mentor replies from any provider: JSON, JSON in a ```json fence,
 * JSON wrapped in prose, a JSON string holding JSON, or broken JSON with literal "\\n".
 * Falls back to clean plain text and never returns the raw JSON envelope.
 */
export function parseMentorReply(text: string, fallbackTitle: string): Reply {
  const trimmed = text.trim();
  const fences = [...trimmed.matchAll(/```(?:json|JSON)?\s*([\s\S]*?)```/g)].map((m) => m[1]!.trim());
  const sources = [...fences, trimmed];
  for (const source of sources) {
    for (const candidate of [source, ...jsonObjectCandidates(source)]) {
      const parsed = tryParseObject(candidate);
      if (parsed && typeof parsed.body === 'string' && parsed.body.trim()) {
        return {
          title: typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title.trim() : fallbackTitle,
          body: unescapeLiteral(parsed.body).trim(),
        };
      }
    }
  }
  const body = fieldByRegex(trimmed, 'body');
  if (body) {
    return { title: fieldByRegex(trimmed, 'title') ?? fallbackTitle, body: body.trim() };
  }
  const plain = unescapeLiteral(trimmed.replace(/```(?:json|JSON)?/g, '')).trim();
  return { title: fallbackTitle, body: plain };
}

export async function askOwnModel(
  input: MentorInput,
  ask: (prompt: string) => Promise<string>,
  fallbackTitle: string,
): Promise<MentorResult> {
  const findings = input.findings ?? analyzeTopology(input.graph);
  const reply = parseMentorReply(await ask(buildMentorPrompt(input, findings)), fallbackTitle);
  return { action: input.action, title: reply.title, body: reply.body, relatedFindings: findings.map((f) => f.code) };
}

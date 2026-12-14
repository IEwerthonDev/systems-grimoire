/**
 * Subconjunto de YAML que arquivos de compose e manifestos de contêineres usam (AD-174): mapas e listas em bloco,
 * escalares simples e entre aspas, coleções em linha, blocos `|` e `>`, âncoras, aliases e a chave de mesclagem `<<`,
 * vários documentos com `---`. Sem dependência: o import inteiro fica num chunk carregado só quando o jogador abre.
 */
export class YamlError extends Error {
  constructor(
    message: string,
    readonly line: number,
  ) {
    super(message);
  }
}

interface Line {
  no: number;
  indent: number;
  text: string;
  raw: string;
}

const MERGE = Symbol('merge');

function stripComment(s: string): string {
  let quote: string | null = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (quote === '"') {
      if (c === '\\') i++;
      else if (c === '"') quote = null;
    } else if (quote === "'") {
      if (c === "'" && s[i + 1] === "'") i++;
      else if (c === "'") quote = null;
    } else if (c === '"' || c === "'") {
      if (i === 0 || /[\s[{,:-]/.test(s[i - 1]!)) quote = c;
    } else if (c === '#' && (i === 0 || /\s/.test(s[i - 1]!))) return s.slice(0, i);
  }
  return s;
}

function toLines(src: string[], firstNo: number): Line[] {
  return src.map((raw, i) => {
    const indent = raw.length - raw.trimStart().length;
    if (/^ *\t/.test(raw) && raw.trim() !== '') throw new YamlError('tab in indentation', firstNo + i);
    return { no: firstNo + i, indent, text: stripComment(raw.slice(indent)).trimEnd(), raw };
  });
}

/** Posição do `:` que separa chave e valor, fora de aspas e colchetes; -1 quando a linha não é entrada de mapa. */
function mapColon(text: string): number {
  if (text.startsWith('[') || text.startsWith('{')) return -1;
  let quote: string | null = null;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quote === '"') {
      if (c === '\\') i++;
      else if (c === '"') quote = null;
    } else if (quote === "'") {
      if (c === "'") quote = null;
    } else if ((c === '"' || c === "'") && i === 0) quote = c;
    else if (c === ':' && (i + 1 === text.length || text[i + 1] === ' ')) return i;
  }
  return -1;
}

function isSeqItem(text: string): boolean {
  return text === '-' || text.startsWith('- ');
}

function unquoteDouble(body: string, line: number): string {
  return body.replace(/\\(x[0-9a-fA-F]{2}|u[0-9a-fA-F]{4}|.)/g, (_, e: string) => {
    if (e[0] === 'x' || e[0] === 'u') return String.fromCharCode(parseInt(e.slice(1), 16));
    const map: Record<string, string> = { n: '\n', t: '\t', r: '\r', '0': '\0', '"': '"', '\\': '\\', '/': '/', ' ': ' ', e: '\x1b' };
    if (map[e] === undefined) throw new YamlError(`bad escape \\${e}`, line);
    return map[e]!;
  });
}

function resolvePlain(s: string): unknown {
  if (s === '' || s === '~' || /^(null|Null|NULL)$/.test(s)) return null;
  if (/^(true|True|TRUE)$/.test(s)) return true;
  if (/^(false|False|FALSE)$/.test(s)) return false;
  if (/^[-+]?\d+$/.test(s)) return Number(s);
  if (/^0x[0-9a-fA-F]+$/.test(s)) return parseInt(s.slice(2), 16);
  if (/^[-+]?(\d+\.\d*|\.\d+|\d+)([eE][-+]?\d+)?$/.test(s)) return Number(s);
  return s;
}

class DocParser {
  private i = 0;
  private readonly anchors = new Map<string, unknown>();

  constructor(private readonly lines: Line[]) {}

  parse(): unknown {
    const value = this.parseNode(0);
    const rest = this.peek();
    if (rest) throw new YamlError('unexpected indentation', rest.no);
    return value;
  }

  private peek(): Line | null {
    while (this.i < this.lines.length && this.lines[this.i]!.text === '') this.i++;
    return this.lines[this.i] ?? null;
  }

  private parseNode(minIndent: number): unknown {
    const line = this.peek();
    if (!line || line.indent < minIndent) return null;
    if (isSeqItem(line.text)) return this.parseSeq(line.indent);
    if (mapColon(line.text) >= 0) return this.parseMap(line.indent);
    this.i++;
    return this.inline(line.text, line.indent - 1, line.no);
  }

  private parseMap(indent: number): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    const merges: unknown[] = [];
    for (let line = this.peek(); line && line.indent === indent && !isSeqItem(line.text); line = this.peek()) {
      const colon = mapColon(line.text);
      if (colon < 0) throw new YamlError('expected "key: value"', line.no);
      const key = this.key(line.text.slice(0, colon).trim(), line.no);
      let rest = line.text.slice(colon + 1).trim();
      this.i++;
      let anchor: string | null = null;
      const a = /^&(\S+)\s*/.exec(rest);
      if (a) {
        anchor = a[1]!;
        rest = rest.slice(a[0].length);
      }
      rest = rest.replace(/^!\S*\s*/, '');
      let value: unknown;
      if (rest === '') {
        const next = this.peek();
        if (next && next.indent > indent) value = this.parseNode(indent + 1);
        else if (next && next.indent === indent && isSeqItem(next.text)) value = this.parseSeq(indent);
        else value = null;
      } else if (/^[|>]/.test(rest)) value = this.blockScalar(rest, indent, line.no);
      else value = this.inline(rest, indent, line.no);
      if (anchor) this.anchors.set(anchor, value);
      if (key === MERGE) merges.push(...(Array.isArray(value) ? value : [value]));
      else out[key] = value;
    }
    for (const m of merges) {
      if (!m || typeof m !== 'object' || Array.isArray(m)) continue;
      for (const [k, v] of Object.entries(m)) if (!(k in out)) out[k] = v;
    }
    return out;
  }

  private key(raw: string, no: number): string | typeof MERGE {
    if (raw === '<<') return MERGE;
    if (raw.startsWith('?')) throw new YamlError('complex keys are not supported', no);
    if (raw.startsWith('"') && raw.endsWith('"') && raw.length >= 2) return unquoteDouble(raw.slice(1, -1), no);
    if (raw.startsWith("'") && raw.endsWith("'") && raw.length >= 2) return raw.slice(1, -1).replace(/''/g, "'");
    return raw;
  }

  private parseSeq(indent: number): unknown[] {
    const out: unknown[] = [];
    for (let line = this.peek(); line && line.indent === indent && isSeqItem(line.text); line = this.peek()) {
      const after = line.text.slice(1);
      const body = after.trimStart();
      if (body === '') {
        this.i++;
        out.push(this.parseNode(indent + 1));
        continue;
      }
      const itemIndent = indent + 1 + (after.length - body.length);
      let anchor: string | null = null;
      let text = body;
      const a = /^&(\S+)\s*/.exec(text);
      if (a) {
        anchor = a[1]!;
        text = text.slice(a[0].length);
      }
      let value: unknown;
      if (text === '') {
        this.i++;
        value = this.parseNode(indent + 1);
      } else if (isSeqItem(text) || mapColon(text) >= 0) {
        this.lines[this.i] = { ...line, indent: itemIndent, text };
        value = isSeqItem(text) ? this.parseSeq(itemIndent) : this.parseMap(itemIndent);
      } else if (/^[|>]/.test(text)) {
        this.i++;
        value = this.blockScalar(text, indent, line.no);
      } else {
        this.i++;
        value = this.inline(text, indent, line.no);
      }
      if (anchor) this.anchors.set(anchor, value);
      out.push(value);
    }
    return out;
  }

  /** Valor na mesma linha da chave; linhas seguintes mais recuadas continuam o texto (aspas, coleção em linha ou simples). */
  private inline(text: string, parentIndent: number, no: number): unknown {
    let s = text.replace(/^!\S*\s*/, '');
    const alias = /^\*(\S+)$/.exec(s);
    if (alias) {
      if (!this.anchors.has(alias[1]!)) throw new YamlError(`unknown alias *${alias[1]}`, no);
      return this.anchors.get(alias[1]!);
    }
    const more = (): boolean => {
      const next = this.peek();
      if (!next || next.indent <= parentIndent) return false;
      s += ` ${next.raw.trim()}`;
      this.i++;
      return true;
    };
    if (s.startsWith('[') || s.startsWith('{')) {
      while (!flowClosed(s)) if (!more()) throw new YamlError('unclosed [ or {', no);
      const parser = new FlowParser(stripComment(s), no, this.anchors);
      return parser.parseAll();
    }
    if (s.startsWith('"')) {
      while (!/^"(?:[^"\\]|\\.)*"/.test(s)) if (!more()) throw new YamlError('unclosed "', no);
      const m = /^"((?:[^"\\]|\\.)*)"/.exec(s)!;
      return unquoteDouble(m[1]!, no);
    }
    if (s.startsWith("'")) {
      while (!/^'(?:[^']|'')*'/.test(s)) if (!more()) throw new YamlError("unclosed '", no);
      const m = /^'((?:[^']|'')*)'/.exec(s)!;
      return m[1]!.replace(/''/g, "'");
    }
    for (let next = this.peek(); next && next.indent > parentIndent && mapColon(next.text) < 0 && !isSeqItem(next.text); next = this.peek()) {
      s += ` ${next.text}`;
      this.i++;
    }
    return resolvePlain(s.trim());
  }

  private blockScalar(header: string, parentIndent: number, no: number): string {
    const m = /^([|>])([+-]?)(\d?)([+-]?)\s*$/.exec(header);
    if (!m) throw new YamlError('bad block scalar header', no);
    const folded = m[1] === '>';
    const chomp = m[2] || m[4];
    const explicit = m[3] ? parentIndent + Number(m[3]) : null;
    const body: string[] = [];
    let indent = explicit;
    while (this.i < this.lines.length) {
      const line = this.lines[this.i]!;
      const blank = line.raw.trim() === '';
      if (!blank && line.indent <= parentIndent) break;
      if (!blank && indent === null) indent = line.indent;
      body.push(blank ? '' : line.raw.slice(indent ?? line.indent));
      this.i++;
    }
    while (body.length > 0 && body[body.length - 1] === '' && chomp !== '+') body.pop();
    let text = '';
    if (folded) {
      body.forEach((l, idx) => {
        if (idx === 0) text = l;
        else if (l === '') text += '\n';
        else if (body[idx - 1] === '') text += l;
        else if (/^\s/.test(l)) text += `\n${l}`;
        else text += ` ${l}`;
      });
    } else text = body.join('\n');
    if (body.length === 0) return '';
    return chomp === '-' ? text : `${text}\n`;
  }
}

function flowClosed(s: string): boolean {
  let depth = 0;
  let quote: string | null = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (quote === '"') {
      if (c === '\\') i++;
      else if (c === '"') quote = null;
    } else if (quote === "'") {
      if (c === "'") quote = null;
    } else if (c === '"' || c === "'") quote = c;
    else if (c === '[' || c === '{') depth++;
    else if (c === ']' || c === '}') {
      depth--;
      if (depth === 0) return true;
    }
  }
  return false;
}

class FlowParser {
  private p = 0;

  constructor(
    private readonly s: string,
    private readonly no: number,
    private readonly anchors: Map<string, unknown>,
  ) {}

  parseAll(): unknown {
    const v = this.value();
    this.ws();
    if (this.p < this.s.length) throw new YamlError('unexpected text after ] or }', this.no);
    return v;
  }

  private ws(): void {
    while (this.p < this.s.length && /\s/.test(this.s[this.p]!)) this.p++;
  }

  private value(): unknown {
    this.ws();
    const c = this.s[this.p];
    if (c === '[') return this.list();
    if (c === '{') return this.map();
    if (c === '"' || c === "'") return this.quoted();
    if (c === '*') {
      const m = /^\*([^\s,\]}]+)/.exec(this.s.slice(this.p))!;
      this.p += m[0].length;
      if (!this.anchors.has(m[1]!)) throw new YamlError(`unknown alias *${m[1]}`, this.no);
      return this.anchors.get(m[1]!);
    }
    return resolvePlain(this.plain(false));
  }

  private plain(isKey: boolean): string {
    const start = this.p;
    while (this.p < this.s.length) {
      const c = this.s[this.p]!;
      if (c === ',' || c === ']' || c === '}') break;
      if (c === ':' && (isKey || /[\s,\]}]/.test(this.s[this.p + 1] ?? ' '))) break;
      this.p++;
    }
    return this.s.slice(start, this.p).trim();
  }

  private quoted(): string {
    const q = this.s[this.p]!;
    const re = q === '"' ? /^"((?:[^"\\]|\\.)*)"/ : /^'((?:[^']|'')*)'/;
    const m = re.exec(this.s.slice(this.p));
    if (!m) throw new YamlError(`unclosed ${q}`, this.no);
    this.p += m[0].length;
    return q === '"' ? unquoteDouble(m[1]!, this.no) : m[1]!.replace(/''/g, "'");
  }

  private list(): unknown[] {
    this.p++;
    const out: unknown[] = [];
    for (;;) {
      this.ws();
      if (this.s[this.p] === ']') {
        this.p++;
        return out;
      }
      out.push(this.value());
      this.ws();
      if (this.s[this.p] === ',') this.p++;
      else if (this.s[this.p] !== ']') throw new YamlError('expected , or ]', this.no);
    }
  }

  private map(): Record<string, unknown> {
    this.p++;
    const out: Record<string, unknown> = {};
    for (;;) {
      this.ws();
      if (this.s[this.p] === '}') {
        this.p++;
        return out;
      }
      const c = this.s[this.p];
      const key = c === '"' || c === "'" ? this.quoted() : this.plain(true);
      this.ws();
      let value: unknown = null;
      if (this.s[this.p] === ':') {
        this.p++;
        value = this.value();
      }
      out[key] = value;
      this.ws();
      if (this.s[this.p] === ',') this.p++;
      else if (this.s[this.p] !== '}') throw new YamlError('expected , or }', this.no);
    }
  }
}

/** Todos os documentos do texto (separados por `---`), na ordem; documentos vazios saem. */
export function parseYamlDocuments(src: string): unknown[] {
  const raw = src.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
  const docs: unknown[] = [];
  let start = 0;
  const flush = (end: number): void => {
    const lines = toLines(raw.slice(start, end), start + 1);
    if (lines.every((l) => l.text === '')) return;
    docs.push(new DocParser(lines).parse());
  };
  for (let i = 0; i < raw.length; i++) {
    const line = raw[i]!;
    if (/^%/.test(line)) {
      raw[i] = '';
      continue;
    }
    const marker = /^(---|\.\.\.)(\s|$)/.exec(line);
    if (!marker) continue;
    flush(i);
    if (marker[1] === '---') {
      const rest = line.slice(3).trim().replace(/^!\S*\s*/, '');
      raw[i] = rest;
      start = i;
    } else start = i + 1;
  }
  flush(raw.length);
  return docs;
}

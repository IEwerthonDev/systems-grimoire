import type { ArchitectureGraph, ComponentNode } from '../schema/architecture-graph';
import { normalizeGraph } from '../schema/normalize-graph';

/** FNV-1a de 64 bits em hex: determinístico, sem depender de crypto do Node ou do browser. */
function fnv64(text: string): string {
  let h = 0xcbf29ce484222325n;
  for (let i = 0; i < text.length; i += 1) {
    h ^= BigInt(text.charCodeAt(i));
    h = (h * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  return h.toString(16).padStart(16, '0');
}

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    return `{${Object.keys(obj)
      .filter((k) => obj[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stable(obj[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

/** O que a peça é para o motor: tipo, réplicas e configuração. Id, rótulo, notas e posição não entram. */
function nodeSeed(node: ComponentNode): string {
  return stable({ type: node.type, replicas: node.replicas ?? 1, config: node.config ?? null });
}

/**
 * Impressão digital do desenho sem posições nem nomes (AD-181): dois desenhos com as mesmas peças, configurações e setas
 * dão o mesmo valor, mesmo com ids, rótulos e lugares diferentes. Refinamento de Weisfeiler-Lehman (cada peça soma o que
 * chega e o que sai dela, por tantas rodadas quanto as peças), depois o multiconjunto de peças e setas em ordem.
 */
export function duelGraphFingerprint(raw: ArchitectureGraph): string {
  const graph = normalizeGraph(raw);
  const ids = graph.nodes.map((n) => n.id);
  const known = new Set(ids);
  const edges = graph.edges.filter((e) => known.has(e.from) && known.has(e.to));
  const edgeTag = (e: (typeof edges)[number]): string => `${e.direction}|${e.intent ?? ''}`;
  let label = new Map(graph.nodes.map((n) => [n.id, fnv64(nodeSeed(n))]));
  for (let round = 0; round < graph.nodes.length; round += 1) {
    const next = new Map<string, string>();
    for (const id of ids) {
      const out = edges.filter((e) => e.from === id).map((e) => `${edgeTag(e)}>${label.get(e.to)}`).sort();
      const inc = edges.filter((e) => e.to === id).map((e) => `${edgeTag(e)}<${label.get(e.from)}`).sort();
      next.set(id, fnv64(`${label.get(id)}|${out.join(',')}|${inc.join(',')}`));
    }
    const before = new Set(label.values()).size;
    label = next;
    if (new Set(label.values()).size === before && round > 0) break;
  }
  const nodes = ids.map((id) => label.get(id)!).sort();
  const links = edges.map((e) => `${label.get(e.from)}>${label.get(e.to)}|${edgeTag(e)}`).sort();
  return fnv64(`${nodes.join(',')}#${links.join(',')}`);
}

export function sameDuelDesign(a: ArchitectureGraph, b: ArchitectureGraph): boolean {
  return duelGraphFingerprint(a) === duelGraphFingerprint(b);
}

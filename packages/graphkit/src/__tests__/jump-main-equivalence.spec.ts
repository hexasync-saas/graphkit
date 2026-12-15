import { expect, it } from 'vitest';
import { mainArrows, type JumpEdge } from '../jump-links.js';

// Straightforward reference: rescan all crossing edges after each repaired cycle.
function reference(nodes: readonly { id: string }[], edges: readonly JumpEdge[]): Set<string> {
  const ids = [...new Set(nodes.map((node) => node.id))];
  const index = new Map(ids.map((id, i) => [id, i]));
  const candidates = edges.filter((edge) => edge.layout !== false && edge.source !== edge.target && index.has(edge.source) && index.has(edge.target));
  const span = (edge: JumpEdge) => Math.abs(index.get(edge.source)! - index.get(edge.target)!);
  const best = (list: JumpEdge[]) => list.reduce<JumpEdge | undefined>((current, edge) => {
    if (!current) return edge;
    if ((current.variant === 'failure') !== (edge.variant === 'failure')) return edge.variant === 'failure' ? current : edge;
    return span(edge) < span(current) ? edge : current;
  }, undefined);
  const incoming = new Map<string, JumpEdge[]>();
  for (const edge of candidates) incoming.set(edge.target, [...(incoming.get(edge.target) ?? []), edge]);
  const preferred = new Map([...incoming].map(([id, list]) => [id, best(list)!]));
  const reached = new Set<string>();
  const result = new Set<string>();
  function reach(id: string, edge?: JumpEdge) {
    reached.add(id);
    if (edge) result.add(edge.id);
    // Match the source's stack traversal and definition order.
    const stack = [id];
    while (stack.length) {
      const source = stack.pop()!;
      for (const [target, chosen] of preferred) {
        if (chosen.source !== source || reached.has(target)) continue;
        reached.add(target);
        result.add(chosen.id);
        stack.push(target);
      }
    }
  }
  for (const id of ids) if (!incoming.has(id)) reach(id);
  while (reached.size < ids.length) {
    const crossing = candidates.filter((edge) => reached.has(edge.source) && !reached.has(edge.target));
    const grouped = new Map<string, JumpEdge[]>();
    for (const edge of crossing) grouped.set(edge.target, [...(grouped.get(edge.target) ?? []), edge]);
    let chosen: JumpEdge | undefined;
    for (const [target, list] of grouped) {
      const candidate = best(list)!;
      if (!chosen || span(candidate) < span(chosen) || (span(candidate) === span(chosen) && index.get(target)! < index.get(chosen.target)!)) chosen = candidate;
    }
    if (chosen) reach(chosen.target, chosen);
    else reach(ids.find((id) => !reached.has(id))!);
  }
  return result;
}

it('matches the source repair semantics over deterministic graphs, cycles, ties, overlays and failures', () => {
  let state = 0x5f3759df;
  const random = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state; };
  for (let sample = 0; sample < 2000; sample++) {
    const count = 1 + random() % 18;
    const nodes = Array.from({ length: count }, (_, i) => ({ id: `n${i}` }));
    const edges: JumpEdge[] = [];
    const edgeCount = random() % 70;
    for (let i = 0; i < edgeCount; i++) edges.push({
      id: `e${i}`, source: `n${random() % (count + 1)}`, target: `n${random() % (count + 1)}`,
      variant: random() % 3 === 0 ? 'failure' : 'default', layout: random() % 7 !== 0,
    });
    expect([...mainArrows(nodes, edges)], `sample ${sample}`).toEqual([...reference(nodes, edges)]);
  }
});

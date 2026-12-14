import { expect, it } from 'vitest';
import { hintedEdges, layoutHint } from '../layout-hint.js';

const nodes = Array.from({ length: 13 }, (_, index) => ({ id: `n${index}`, label: `n${index}`, position: { x: 0, y: 0 } }));
const edge = (source: number, target: number, extra: Record<string, unknown> = {}) => ({ id: `${source}-${target}${extra.variant ?? ''}`, source: `n${source}`, target: `n${target}`, ...extra });

it('selects failure, fan-in and long-span hints while keeping an incoming edge', () => {
  const edges = [edge(0,1),edge(1,2,{variant:'failure'}),edge(3,4),edge(3,4,{variant:'failure'}),edge(10,8),edge(7,8,{variant:'failure'}),edge(6,8),edge(4,8),edge(8,9),edge(1,9),edge(0,9),edge(11,12)];
  expect([...layoutHint(nodes, edges)].sort()).toEqual(['0-9','3-4failure','4-8','6-8','7-8failure']);
  expect(layoutHint(nodes.slice(0,12), edges).size).toBe(0);
});

it('preserves main, protected and staged edges and excludes overlays from the hint input', () => {
  const staged = nodes.map((node,index) => index === 0 ? {...node,layer:0} : index === 2 ? {...node,layer:1} : node);
  const edges = [edge(0,1),edge(1,2),edge(2,3),edge(0,2),edge(0,3,{jump:false}),edge(1,3,{layout:false})];
  let seen: readonly { id: string }[] = [];
  const result = hintedEdges(staged, edges, (_nodes, input) => { seen = input; return new Set(input.map(item => item.id)); });
  expect(seen.map(item => item.id)).not.toContain('1-3');
  expect([...result]).toEqual([]);
});

it('protects edges between stages above Number.MAX_SAFE_INTEGER', () => {
  const staged = nodes.slice(0,3).map(node => ({ ...node, layer: 2 ** 53 }));
  const edges = [edge(0,1), edge(1,2), edge(0,2)];
  expect([...hintedEdges(staged, edges, () => new Set(['0-2']))]).toEqual([]);
});

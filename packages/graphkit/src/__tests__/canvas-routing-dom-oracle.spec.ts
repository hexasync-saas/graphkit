// @vitest-environment jsdom
import { beforeAll, expect, it, vi } from 'vitest';
import type { WorkflowCanvasGraph } from '../canvas.js';
import { randomGraph, randomKinds } from './routing-graphs.js';

// The complete canvas DOM with today's routing must equal the DOM the same canvas draws with the former routing.

type Loaded = Awaited<ReturnType<typeof load>>;
let former: Loaded; let current: Loaded;
beforeAll(async () => { former = await load(true); });
beforeAll(async () => { current = await load(false); });

async function load(frozenRouting: boolean) {
  vi.resetModules();
  const used = vi.fn();
  if (frozenRouting) {
    vi.doMock('../routing/route-edges.js', async original => {
      const frozen = await import('./frozen-routing/route-edges.js');
      const routeEdgesFromSnapshot: typeof frozen.routeEdgesFromSnapshot = (rects, edges) => { used(); return frozen.routeEdgesFromSnapshot(rects, edges); };
      return { ...await original<object>(), ...frozen, routeEdgesFromSnapshot, createSnapshotRoutingPasses: (rects: Parameters<typeof routeEdgesFromSnapshot>[0]) => (edges: Parameters<typeof routeEdgesFromSnapshot>[1]) => routeEdgesFromSnapshot(rects, edges) };
    });
    vi.doMock('../jump-links.js', async () => await import('./frozen-routing/jump-links.js'));
  } else { vi.doUnmock('../routing/route-edges.js'); vi.doUnmock('../jump-links.js'); }
  return { createWorkflowCanvas: (await import('../canvas.js')).createWorkflowCanvas, used };
}

/** A graph the canvas accepts: finite boxes, unique ids, existing ends; parents become expanded groups. */
function drawable(seed: number): WorkflowCanvasGraph {
  const { rects, edges } = randomGraph(seed);
  const good = rects.filter((rect, i) => [rect.x, rect.y, rect.w, rect.h].every(Number.isFinite) && rect.w > 0 && rect.h > 0 && rects.findIndex(other => other.id === rect.id) === i);
  const known = new Map(good.map(rect => [rect.id, rect])); const groups = new Set(good.flatMap(rect => rect.parent && known.has(rect.parent) ? [rect.parent] : []));
  return {
    nodes: good.map(rect => { const parent = rect.parent ? known.get(rect.parent) : undefined; return { id: rect.id, label: rect.id, position: { x: rect.x - (parent?.x ?? 0), y: rect.y - (parent?.y ?? 0) }, width: rect.w, height: rect.h, ...(parent ? { parent: parent.id } : {}), ...(groups.has(rect.id) ? { group: { expanded: true } } : {}) }; }),
    edges: edges.filter(edge => known.has(edge.source) && known.has(edge.target)).map(edge => ({ id: edge.id, source: edge.source, target: edge.target, label: edge.id, ...(edge.sourcePort ? { sourcePort: edge.sourcePort } : {}), ...(edge.targetPort ? { targetPort: edge.targetPort } : {}) })),
  } as WorkflowCanvasGraph;
}

function draw(seed: number, { createWorkflowCanvas, used }: Loaded) {
  used.mockClear();
  document.body.replaceChildren();
  const host = document.createElement('div'); document.body.append(host);
  const graph = drawable(seed); const states: string[] = [];
  const canvas = createWorkflowCanvas(host, graph, {});
  // The number in a canvas's marker ids counts the canvases on the page; it says nothing about routing.
  const keep = () => states.push(host.innerHTML.replace(/graphkit-arrow-\d+/g, 'graphkit-arrow'), JSON.stringify([...graph.edges].map(edge => canvas.getEdgeRoute(edge.id) ?? null)), JSON.stringify(canvas.getSnapshot()));
  try {
    keep();
    const first = graph.nodes[0]!;
    canvas.graphState.updateNode(first.id, { position: { x: first.position!.x + 137, y: first.position!.y + 61 } }); keep();
    canvas.graphState.updateNode(first.id, { width: first.width! + 80 }); keep();
  } finally { canvas.destroy(); host.remove(); }
  return { states, routed: used.mock.calls.length };
}

/** Where two texts first differ, instead of a diff of two complete documents. */
function difference(before: string, now: string) {
  let at = 0; while (at < before.length && before[at] === now[at]) at++;
  return at === before.length && at === now.length ? 'equal' : `${before.slice(Math.max(0, at - 80), at + 80)} became ${now.slice(Math.max(0, at - 80), at + 80)}`;
}

it.each(randomKinds.map((kind, index) => [kind, 8 + index] as const))('draws exactly the former canvas, before and after a move and a resize: %s', (_kind, seed) => {
  const before = draw(seed, former);
  const now = draw(seed, current);
  expect(before.routed).toBeGreaterThan(0);
  expect(now.routed).toBe(0);
  expect(before.states[0]).toContain('<path');
  for (const [index, state] of now.states.entries()) expect(state === before.states[index], `state ${index}: ${difference(before.states[index]!, state)}`).toBe(true);
});

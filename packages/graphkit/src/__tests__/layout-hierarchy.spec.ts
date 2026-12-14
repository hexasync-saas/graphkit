// Ported from the extension's Task Flow layout specs (`test/taskFlow/taskFlowCanvas.spec.ts` "lays out nested visible
// phases and routes, including collapsed endpoints", `test/acceptance/previewLocale.spec.ts`), with neutral names.
// The exact geometry below is what the extension's `layoutTaskFlow` drew for the same input before the move.
import { describe, expect, it } from 'vitest';
import type { WorkflowCanvasGraph, WorkflowCanvasNode } from '../canvas.js';
import { layoutWorkflowHierarchy, type WorkflowHierarchyLayoutGroup, type WorkflowHierarchyLayoutInput, type WorkflowHierarchyLayoutOptions } from '../layout-hierarchy.js';

/** Geometry `layoutTaskFlow` drew for the same input in the extension (captured before the move): [id, parentId, type, open, x, y, width, height, keeps style]. */
const SMALL = {
  collapsed: {"nodes":[["a",null,null,null,0,0,240,64,1],["b",null,null,null,296,0,240,64,1],["g",null,"wf-group",false,296,120,240,64,0]],"edges":[["ab","a","b"],["ag","a","g"]]},
  worker: {"nodes":[["a",null,null,null,0,0,240,64,1],["b",null,null,null,296,0,240,64,1],["g",null,"wf-group",true,296,120,360,176,0],["f","g","wf-group",false,24,88,312,64,0]],"edges":[["ab","a","b"],["ag","a","f"]]},
  phase: {"nodes":[["a",null,null,null,0,0,240,64,1],["b",null,null,null,296,0,240,64,1],["g",null,"wf-group",true,296,120,360,360,0],["f","g","wf-group",true,24,88,312,248,0],["m1","f",null,null,32,80,240,64,1],["m2","f",null,null,32,160,240,64,1]],"edges":[["ab","a","b"],["ag","a","m1"],["m1m2","m1","m2"]]},
  big: {"nodes":[["a",null,null,null,0,0,280,80,1],["b",null,null,null,336,0,280,80,1],["g",null,"wf-group",true,336,136,400,454,0],["f","g","wf-group",true,24,108,352,322,0],["m1","f",null,null,32,80,280,90,1],["m2","f",null,null,32,202,280,80,1]],"edges":[["ab","a","b"],["ag","a","m1"],["m1m2","m1","m2"]]},
} as const;
const RICH = {
  collapsed: {"nodes":[["a",null,null,null,0,0,240,64,1],["b",null,null,null,296,0,240,64,1],["g1",null,"wf-group",false,296,120,240,64,0],["c",null,null,null,592,0,240,64,1],["g2",null,"wf-group",false,888,0,240,64,0],["d",null,null,null,592,120,240,64,1]],"edges":[["ab","a","b"],["ag1","a","g1"],["bc","b","c"],["g1d","g1","d"],["cg2","c","g2"],["g1c","g1","c"],["dg2","d","g2"]]},
  g1: {"nodes":[["a",null,null,null,0,0,240,64,1],["b",null,null,null,296,0,240,64,1],["g1",null,"wf-group",true,296,120,360,424,0],["c",null,null,null,712,0,240,64,1],["g2",null,"wf-group",false,1008,0,240,64,0],["d",null,null,null,712,120,240,64,1],["f1","g1","wf-group",false,24,88,312,64,0],["f2","g1","wf-group",false,24,176,312,64,0],["r1","g1",null,null,32,264,240,64,1],["r2","g1",null,null,32,344,240,64,1]],"edges":[["ab","a","b"],["ag1","a","f1"],["bc","b","c"],["g1d","f2","d"],["cg2","c","g2"],["g1c","r1","c"],["dg2","d","g2"],["f1f2","f1","f2"],["r1r2","r1","r2"]]},
  open: {"nodes":[["a",null,null,null,0,0,240,64,1],["b",null,null,null,296,0,240,64,1],["g1",null,"wf-group",true,296,120,360,608,0],["c",null,null,null,712,0,240,64,1],["g2",null,"wf-group",true,1008,0,360,176,0],["d",null,null,null,712,120,240,64,1],["f1","g1","wf-group",true,24,88,312,248,0],["m1","f1",null,null,32,80,240,64,1],["m2","f1",null,null,32,160,240,64,1],["f2","g1","wf-group",false,24,360,312,64,0],["r1","g1",null,null,32,448,240,64,1],["r2","g1",null,null,32,528,240,64,1],["f3","g2","wf-group",false,24,88,312,64,0]],"edges":[["ab","a","b"],["ag1","a","m1"],["bc","b","c"],["g1d","f2","d"],["cg2","c","f3"],["g1c","r1","c"],["dg2","d","f3"],["m1m2","m1","m2"],["f1f2","f1","f2"],["r1r2","r1","r2"]]},
  all: {"nodes":[["a",null,null,null,0,0,240,64,1],["b",null,null,null,296,0,240,64,1],["g1",null,"wf-group",true,296,120,360,712,0],["c",null,null,null,712,0,240,64,1],["g2",null,"wf-group",true,1008,0,360,280,0],["d",null,null,null,712,120,240,64,1],["f1","g1","wf-group",true,24,88,312,248,0],["m1","f1",null,null,32,80,240,64,1],["m2","f1",null,null,32,160,240,64,1],["f2","g1","wf-group",true,24,360,312,168,0],["m3","f2",null,null,32,80,240,64,1],["r1","g1",null,null,32,552,240,64,1],["r2","g1",null,null,32,632,240,64,1],["f3","g2","wf-group",true,24,88,312,168,0],["m4","f3",null,null,32,80,240,64,1]],"edges":[["ab","a","b"],["ag1","a","m1"],["bc","b","c"],["g1d","m3","d"],["cg2","c","m4"],["g1c","r1","c"],["dg2","d","f3"],["m1m2","m1","m2"],["m2m3","m2","m3"],["f1f2","f1","f2"],["r1r2","r1","r2"]]},
  measured: {"nodes":[["a",null,null,null,0,0,240,64,1],["b",null,null,null,296,0,240,90,1],["g1",null,"wf-group",true,296,146,360,812,0],["c",null,null,null,712,0,240,64,1],["g2",null,"wf-group",true,1008,0,360,280,0],["d",null,null,null,712,120,240,64,1],["f1","g1","wf-group",true,24,128,312,302,0],["m1","f1",null,null,32,98,240,100,1],["m2","f1",null,null,32,214,240,64,1],["f2","g1","wf-group",true,24,454,312,168,0],["m3","f2",null,null,32,80,240,64,1],["r1","g1",null,null,32,646,240,70,1],["r2","g1",null,null,32,732,240,64,1],["f3","g2","wf-group",true,24,88,312,168,0],["m4","f3",null,null,32,80,240,64,1]],"edges":[["ab","a","b"],["ag1","a","m1"],["bc","b","c"],["g1d","m3","d"],["cg2","c","m4"],["g1c","r1","c"],["dg2","d","f3"],["m1m2","m1","m2"],["m2m3","m2","m3"],["f1f2","f1","f2"],["r1r2","r1","r2"]]},
  large: {"nodes":[["a",null,null,null,0,0,280,80,1],["b",null,null,null,336,0,280,90,1],["g1",null,"wf-group",true,336,146,400,950,0],["c",null,null,null,792,0,280,80,1],["g2",null,"wf-group",true,1128,0,400,312,0],["d",null,null,null,792,136,280,80,1],["f1","g1","wf-group",true,24,128,352,350,0],["m1","f1",null,null,32,98,280,100,1],["m2","f1",null,null,32,230,280,80,1],["f2","g1","wf-group",true,24,502,352,200,0],["m3","f2",null,null,32,80,280,80,1],["r1","g1",null,null,32,726,280,80,1],["r2","g1",null,null,32,838,280,80,1],["f3","g2","wf-group",true,24,88,352,200,0],["m4","f3",null,null,32,80,280,80,1]],"edges":[["ab","a","b"],["ag1","a","m1"],["bc","b","c"],["g1d","m3","d"],["cg2","c","m4"],["g1c","r1","c"],["dg2","d","f3"],["m1m2","m1","m2"],["m2m3","m2","m3"],["f1f2","f1","f2"],["r1r2","r1","r2"]]},
} as const;

const pick = (graph: WorkflowCanvasGraph) => ({
  nodes: graph.nodes.map(node => [node.id, node.parentId ?? null, node.type ?? null, node.group?.expanded ?? null, node.position.x, node.position.y, node.width, node.height, node.style === undefined ? 0 : 1]),
  edges: graph.edges.map(edge => [edge.id, edge.source, edge.target]),
});

interface Sizing { cardWidth?: number; cardHeight?: number; heights?: ReadonlyMap<string, number> }
/** A host card as the extension built it: card width, the larger of the card height and the measured height, and a style. */
const cardOf = (sizing: Sizing) => (id: string): WorkflowCanvasNode => ({
  id, label: id.toUpperCase(), position: { x: 0, y: 0 }, width: sizing.cardWidth ?? 240, height: Math.max(sizing.cardHeight ?? 64, sizing.heights?.get(id) ?? 0),
  style: { 'border-radius': 'var(--bh-radius-100)' },
});
const edge = (id: string, source: string, target: string, sites: { sourceSite?: string; targetSite?: string } = {}) => ({ id, source, target, ...sites });

/** Three top-level cards; `g` holds one frame `f` with two members. */
const small = (expanded: string[], sizing: Sizing = {}): WorkflowHierarchyLayoutInput => {
  const card = cardOf(sizing);
  return {
    nodes: ['a', 'b', 'g'].map(card),
    edges: [edge('ab', 'a', 'b'), edge('ag', 'a', 'g', { targetSite: 'm1' })],
    groups: new Map([['g', { frames: [{ node: card('f'), members: ['m1', 'm2'].map(card) }], edges: [edge('m1m2', 'm1', 'm2')] }]]),
    expanded,
  };
};

/** Six top-level cards; `g1` holds two frames and two direct members, `g2` one frame. */
const rich = (expanded: string[], sizing: Sizing = {}): WorkflowHierarchyLayoutInput => {
  const card = cardOf(sizing);
  const groups = new Map<string, WorkflowHierarchyLayoutGroup>([
    ['g1', { frames: [{ node: card('f1'), members: ['m1', 'm2'].map(card) }, { node: card('f2'), members: [card('m3')] }], members: ['r1', 'r2'].map(card), edges: [edge('m1m2', 'm1', 'm2'), edge('m2m3', 'm2', 'm3'), edge('f1f2', 'f1', 'f2'), edge('r1r2', 'r1', 'r2')] }],
    ['g2', { frames: [{ node: card('f3'), members: [card('m4')] }] }],
  ]);
  return {
    nodes: ['a', 'b', 'g1', 'c', 'g2', 'd'].map(card),
    edges: [edge('ab', 'a', 'b'), edge('ag1', 'a', 'g1', { targetSite: 'm1' }), edge('bc', 'b', 'c'), edge('g1d', 'g1', 'd', { sourceSite: 'm3' }), edge('cg2', 'c', 'g2', { targetSite: 'm4' }), edge('g1c', 'g1', 'c', { sourceSite: 'r1' }), edge('dg2', 'd', 'g2', { targetSite: 'f3' })],
    groups, expanded,
  };
};

const ALL = ['g1', 'f1', 'f2', 'g2', 'f3'];
const measured = { heights: new Map([['m1', 100], ['r1', 70], ['b', 90]]), headers: new Map([['g1', 120], ['f1', 90], ['f2', 40]]) };

describe('hierarchical layout', () => {
  it('lays out nested visible frames and routes, including collapsed endpoints', async () => {
    let graph = await layoutWorkflowHierarchy(small([]));
    expect(graph.nodes.some(node => node.id === 'f')).toBe(false);
    expect(graph.nodes.find(node => node.id === 'g')).toMatchObject({ type: 'wf-group', group: { expanded: false } });
    graph = await layoutWorkflowHierarchy(small(['g']));
    expect(graph.nodes.find(node => node.id === 'f')?.parentId).toBe('g');
    expect(graph.nodes.some(node => node.parentId === 'f')).toBe(false);
    graph = await layoutWorkflowHierarchy(small(['g', 'f']));
    expect(graph.nodes.filter(node => node.parentId === 'f')).toHaveLength(2);
    expect(graph.edges.some(item => item.id === 'm1m2')).toBe(true);
    for (const item of graph.edges) expect([graph.nodes.some(node => node.id === item.source), graph.nodes.some(node => node.id === item.target)]).toEqual([true, true]);
  });

  it('draws exactly what the extension drew for the same input', async () => {
    expect(pick(await layoutWorkflowHierarchy(small([])))).toEqual(SMALL.collapsed);
    expect(pick(await layoutWorkflowHierarchy(small(['g'])))).toEqual(SMALL.worker);
    expect(pick(await layoutWorkflowHierarchy(small(['g', 'f'])))).toEqual(SMALL.phase);
    const big = { cardWidth: 280, cardHeight: 80, heights: new Map([['m1', 90]]) };
    expect(pick(await layoutWorkflowHierarchy(small(['g', 'f'], big), { cardWidth: 280, cardHeight: 80, gap: 32, headers: new Map([['g', 100], ['f', 70]]) }))).toEqual(SMALL.big);
  });

  it('stacks frames, then direct members, and moves each edge end to its deepest drawn ancestor', async () => {
    expect(pick(await layoutWorkflowHierarchy(rich([])))).toEqual(RICH.collapsed);
    expect(pick(await layoutWorkflowHierarchy(rich(['g1'])))).toEqual(RICH.g1);
    expect(pick(await layoutWorkflowHierarchy(rich(['g1', 'f1', 'g2'])))).toEqual(RICH.open);
    expect(pick(await layoutWorkflowHierarchy(rich(ALL)))).toEqual(RICH.all);
  });

  it('starts children below a measured header and stacks measured heights, at both card sizes and spacings', async () => {
    expect(pick(await layoutWorkflowHierarchy(rich(ALL, { heights: measured.heights }), { headers: measured.headers }))).toEqual(RICH.measured);
    const large: WorkflowHierarchyLayoutOptions = { cardWidth: 280, cardHeight: 80, gap: 32, headers: measured.headers };
    expect(pick(await layoutWorkflowHierarchy(rich(ALL, { cardWidth: 280, cardHeight: 80, heights: measured.heights }), large))).toEqual(RICH.large);
  });

  it('gives the same IDs and positions whatever the labels say', async () => {
    const input = rich(ALL); const renamed = { ...input, nodes: input.nodes.map(node => ({ ...node, label: `${node.label} (renamed)` })) };
    const strip = (graph: WorkflowCanvasGraph) => ({ nodes: graph.nodes.map(node => [node.id, node.position, node.width, node.height]), edges: graph.edges.map(item => [item.id, item.source, item.target]) });
    expect(strip(await layoutWorkflowHierarchy(renamed))).toEqual(strip(await layoutWorkflowHierarchy(input)));
  });

  it('leaves its input unchanged, drops the site fields, and honours a custom group type and cancellation', async () => {
    const input = rich(ALL); const before = structuredClone({ nodes: input.nodes, edges: input.edges, groups: [...input.groups!] });
    const graph = await layoutWorkflowHierarchy(input, { groupType: 'frame' });
    expect({ nodes: input.nodes, edges: input.edges, groups: [...input.groups!] }).toEqual(before);
    expect(graph.edges.every(item => !('sourceSite' in item) && !('targetSite' in item))).toBe(true);
    expect(graph.nodes.filter(node => node.type === 'frame').map(node => node.id)).toEqual(['g1', 'g2', 'f1', 'f2', 'f3']);
    const controller = new AbortController(); controller.abort();
    await expect(layoutWorkflowHierarchy(input, { signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
  });
});

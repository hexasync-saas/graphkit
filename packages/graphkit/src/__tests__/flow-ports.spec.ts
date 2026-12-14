// `withWorkflowPorts`, moved from the extension's compact flow canvas (`withPorts`). The extension has no direct spec
// for it (its compact-flow specs drive it through the mounted canvas), so these cases pin the behaviour of its source.
import { describe, expect, it } from 'vitest';
import type { WorkflowCanvasEdge, WorkflowCanvasNode } from '../canvas.js';
import { withWorkflowPorts } from '../flow-ports.js';

const node = (id: string, x: number, y: number, extra: Partial<WorkflowCanvasNode> = {}): WorkflowCanvasNode => ({ id, label: id, position: { x, y }, ...extra });
const edge = (id: string, source: string, target: string): WorkflowCanvasEdge => ({ id, source, target });
const ports = (edges: readonly WorkflowCanvasEdge[]) => edges.map(item => [item.id, item.sourcePort ?? null, item.targetPort ?? null]);

describe('flow ports', () => {
  // Going down: a node is 72 high unless measured, and the layer gap is 56, so a skip starts at a gap of 112.
  const nodes = [node('s', 0, 0), node('next', 0, 136), node('right', 300, 300), node('left', -200, 300), node('below', 0, 300), node('close', 0, 50)];

  it('pins an edge between adjacent layers to the flow sides, going down', () => {
    expect(ports(withWorkflowPorts(nodes, [edge('e', 's', 'next')], 'down'))).toEqual([['e', 'bottom', 'top']]);
  });

  it('lets a skip edge leave from the side its target lies on and moves skip edges last', () => {
    const edges = [edge('toRight', 's', 'right'), edge('toNext', 's', 'next'), edge('toLeft', 's', 'left')];
    expect(ports(withWorkflowPorts(nodes, edges, 'down'))).toEqual([['toNext', 'bottom', 'top'], ['toRight', 'right', 'top'], ['toLeft', 'left', 'top']]);
  });

  it('leaves an overlapping, aligned-skip or dangling edge unchanged, as the same object', () => {
    const edges = [edge('overlap', 's', 'close'), edge('aligned', 's', 'below'), edge('dangling', 's', 'missing')];
    const result = withWorkflowPorts(nodes, edges, 'down');
    expect(result).toEqual(edges);
    result.forEach((item, index) => expect(item).toBe(edges[index]));
  });

  it('uses a measured source height going down, and the source width going right', () => {
    expect(ports(withWorkflowPorts(nodes, [edge('e', 's', 'next')], 'down', new Map([['s', 200]])))).toEqual([['e', null, null]]);
    const across = [node('a', 0, 0, { width: 100 }), node('b', 150, 0), node('c', 0, 40), node('d', 300, 0)];
    // a → b: 50 past a's 100 px; c → d: 20 past the 280 px default width; b → a: behind.
    expect(ports(withWorkflowPorts(across, [edge('ab', 'a', 'b'), edge('cd', 'c', 'd'), edge('ba', 'b', 'a')], 'right'))).toEqual([['ab', 'right', 'left'], ['cd', 'right', 'left'], ['ba', null, null]]);
    // Going right, a skip below the source leaves from the bottom, above it from the top.
    const skips = [node('s', 0, 0, { width: 100 }), node('below', 300, 80), node('above', 300, -80)];
    expect(ports(withWorkflowPorts(skips, [edge('down', 's', 'below'), edge('up', 's', 'above')], 'right'))).toEqual([['down', 'bottom', 'left'], ['up', 'top', 'left']]);
  });

  it('measures children from their parent and honours the defaults it is given', () => {
    const nested = [node('s', 0, 0), node('frame', 100, 100), node('child', 10, 10, { parentId: 'frame' })];
    expect(ports(withWorkflowPorts(nested, [edge('e', 's', 'child')], 'down'))).toEqual([['e', 'bottom', 'top']]);
    expect(ports(withWorkflowPorts(nested, [edge('e', 's', 'child')], 'down', undefined, { defaultHeight: 120 }))).toEqual([['e', null, null]]);
    expect(ports(withWorkflowPorts(nodes, [edge('e', 's', 'right')], 'down', undefined, { layerGap: 200 }))).toEqual([['e', 'bottom', 'top']]);
  });

  it('does not change its input', () => {
    const edges = [edge('a', 's', 'next'), edge('b', 's', 'right')]; const before = structuredClone(edges);
    withWorkflowPorts(nodes, edges, 'down');
    expect(edges).toEqual(before);
  });
});

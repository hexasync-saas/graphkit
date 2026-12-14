// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

it.each([false, true])('restores a pinned trace after its node is temporarily hidden in controlled=%s', controlled => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'A', position: { x: 0, y: 0 } },
    { id: 'b', label: 'B', position: { x: 300, y: 0 } },
  ], edges: [{ id: 'ab', source: 'a', target: 'b' }, { id: 'ba', source: 'b', target: 'a' }] }, { controlled: { nodes: controlled }, jumps: false });
  try {
    canvas.trace('a', { direction: 'out', depth: 'all' });
    expect(host.querySelector('[data-node-id="a"]')?.getAttribute('data-traced')).toBe('true');
    const graph = canvas.getSnapshot(); canvas.setGraph({ ...graph, nodes: graph.nodes.map(node => node.id === 'a' ? { ...node, hidden: true } : node) });
    expect(host.querySelector('[data-node-id="a"]')).toBeNull();
    canvas.setGraph(graph);
    expect(host.querySelector('[data-node-id="a"]')?.getAttribute('data-traced')).toBe('true');
    expect(host.querySelector('[data-edge-id="ab"]')?.getAttribute('data-traced')).toBe('true');
  } finally { canvas.destroy(); host.remove(); }
});

it('forgets a pinned descendant trace after a group is collapsed and expanded', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'g', label: 'Group', position: { x: 0, y: 0 }, width: 250, height: 150, group: { expanded: true } },
    { id: 'a', label: 'A', parentId: 'g', position: { x: 20, y: 20 } },
    { id: 'b', label: 'B', position: { x: 400, y: 0 } },
  ], edges: [{ id: 'ab', source: 'a', target: 'b' }] }, { jumps: false });
  try {
    canvas.trace('a', { direction: 'out', depth: 'all' }); const graph = canvas.getSnapshot();
    canvas.setGraph({ ...graph, nodes: graph.nodes.map(node => node.id === 'g' ? { ...node, group: { expanded: false } } : node) });
    expect(host.querySelector('[data-node-id="a"]')).toBeNull(); canvas.setGraph(graph);
    expect(host.querySelector('[data-node-id="a"]')?.getAttribute('data-traced')).toBeNull();
  } finally { canvas.destroy(); host.remove(); }
});

it('forgets a pin when its node is removed, even if the same id is later reintroduced', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 300, y: 0 } }], edges: [{ id: 'ab', source: 'a', target: 'b' }] }, { jumps: false });
  try {
    canvas.trace('a', { direction: 'out', depth: 'all' }); const original = canvas.getSnapshot();
    canvas.setGraph({ nodes: original.nodes.filter(node => node.id !== 'a'), edges: [] }); canvas.setGraph(original);
    expect(host.querySelector('[data-node-id="a"]')?.getAttribute('data-traced')).toBeNull();
  } finally { canvas.destroy(); host.remove(); }
});

it.each([false, true])('pins a drawn hidden node for tracing when it becomes visible, controlled=%s', controlled => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'A', position: { x: 0, y: 0 }, hidden: true },
    { id: 'b', label: 'B', position: { x: 300, y: 0 } },
  ], edges: [{ id: 'ab', source: 'a', target: 'b' }, { id: 'ba', source: 'b', target: 'a' }] }, { controlled: { nodes: controlled }, jumps: false });
  try {
    const outside = document.createElement('button'); document.body.append(outside); outside.focus();
    const before = canvas.getSnapshot(); let proposals = 0; const off = canvas.graphState.subscribeProposals(() => { proposals++; });
    expect(canvas.trace('a', { direction: 'out', depth: 'all' })).toBeNull();
    expect(document.activeElement).toBe(outside); expect(canvas.getSnapshot()).toEqual(before); expect(proposals).toBe(0); off(); outside.remove();
    expect(host.querySelector('[data-node-id="a"]')).toBeNull();
    const graph = canvas.getSnapshot(); canvas.setGraph({ ...graph, nodes: graph.nodes.map(node => node.id === 'a' ? { ...node, hidden: false } : node) });
    expect(host.querySelector('[data-node-id="a"]')?.getAttribute('data-traced')).toBe('true');
    expect(host.querySelector('[data-edge-id="ab"]')?.getAttribute('data-traced')).toBe('true');
  } finally { canvas.destroy(); host.remove(); }
});

it('does not pin a collapsed descendant or missing id for a later graph update', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'g', label: 'Group', position: { x: 0, y: 0 }, width: 250, height: 150, group: { expanded: false } },
    { id: 'a', label: 'A', parentId: 'g', position: { x: 20, y: 20 } },
  ], edges: [] }, { jumps: false });
  try {
    expect(canvas.trace('a', { direction: 'out', depth: 'all' })).toBeNull();
    expect(canvas.trace('missing', { direction: 'out', depth: 'all' })).toBeNull();
    const graph = canvas.getSnapshot(); canvas.setGraph({ ...graph, nodes: graph.nodes.map(node => node.id === 'g' ? { ...node, group: { expanded: true } } : node) });
    expect(host.querySelector('[data-node-id="a"]')?.getAttribute('data-traced')).toBeNull();
    canvas.setGraph({ ...canvas.getSnapshot(), nodes: [...canvas.getSnapshot().nodes, { id: 'missing', label: 'New', position: { x: 400, y: 0 } }] });
    expect(host.querySelector('[data-node-id="missing"]')?.getAttribute('data-traced')).toBeNull();
  } finally { canvas.destroy(); host.remove(); }
});

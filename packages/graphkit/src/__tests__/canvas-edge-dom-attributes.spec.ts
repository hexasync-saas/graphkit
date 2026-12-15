// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvasEdge } from '../canvas.js';
import { createWorkflowRendererRegistry } from '../renderer-registry.js';
import { serializeWorkflowGraph, deserializeWorkflowGraph } from '../graph-serialization.js';

it('applies edge wrapper attributes and updates listeners for path, label and custom content', () => {
  const host = document.createElement('div'); document.body.append(host); const first = vi.fn(); const next = vi.fn();
  const registry = createWorkflowRendererRegistry<any>(() => {});
  registry.register('edge', 'custom', el => { const path = document.createElementNS('http://www.w3.org/2000/svg', 'path'); path.dataset.customContent = ''; el.append(path); return { update() {}, dispose() {} }; });
  const edge = { id: 'e', source: 'a', target: 'b', type: 'custom', label: 'Label', domAttributes: { 'data-host': 'one', 'aria-description': 'Host', onKeyup: first } } as WorkflowCanvasEdge;
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 300, y: 0 } }], edges: [edge] }, { renderers: registry, controlled: { edges: true } });
  try {
    const path = host.querySelector<SVGElement>('[data-edge-hit="e"]')!; const group = path.parentElement!;
    expect(group.getAttribute('data-host')).toBe('one'); expect(group.getAttribute('aria-description')).toBe('Host');
    for (const child of [path, host.querySelector('[data-edge-label="e"]')!, host.querySelector('[data-custom-content]')!]) child.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true }));
    expect(first).toHaveBeenCalledTimes(3);
    canvas.setGraph({ ...canvas.getSnapshot(), edges: [{ ...edge, domAttributes: { 'data-host': 'two', onKeyup: next } } as WorkflowCanvasEdge] });
    expect(group.getAttribute('data-host')).toBe('two'); expect(group.hasAttribute('aria-description')).toBe(false);
    path.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true })); expect(first).toHaveBeenCalledTimes(3); expect(next).toHaveBeenCalledOnce();
    canvas.setGraph({ ...canvas.getSnapshot(), edges: [] }); path.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true })); expect(next).toHaveBeenCalledOnce();
  } finally { canvas.destroy(); host.remove(); }
});

it('rejects reserved edge attributes before graph or defaults change and round-trips data attributes', () => {
  const host = document.createElement('div'); document.body.append(host);
  const edge = { id: 'e', source: 'a', target: 'b', domAttributes: { 'data-owner': 'team', 'aria-description': 'Custom' } };
  const graph = { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 200, y: 0 } }], edges: [edge] };
  const serialized = serializeWorkflowGraph(graph, { x: 0, y: 0, zoom: 1 }); expect(deserializeWorkflowGraph(serialized).graph.edges[0]).toMatchObject(edge);
  expect(() => serializeWorkflowGraph({ ...graph, edges: [{ ...edge, domAttributes: { 'on:CustomEvent': [() => {}] } }] }, { x: 0, y: 0, zoom: 1 })).toThrow();
  const canvas = createWorkflowCanvas(host, graph);
  try {
    expect(() => canvas.graphState.updateEdge('e', { domAttributes: { 'data-edge-id': 'other' } })).toThrow(/Unsupported edge DOM attribute/);
    expect(() => canvas.setGraph({ ...graph, edges: [{ ...edge, domAttributes: { onclick: 'code' } }] })).toThrow(/Unsupported edge DOM event/);
    expect(() => canvas.setDefaultEdgeOptions({ domAttributes: { style: 'display:none' } })).toThrow(/Unsupported edge DOM attribute/);
    expect(canvas.getSnapshot().edges[0]?.domAttributes).toEqual(edge.domAttributes);
    const group = host.querySelector('[data-edge-hit="e"]')!.parentElement!; expect(group.getAttribute('data-owner')).toBe('team'); expect(group.getAttribute('aria-description')).toBe('Custom');
    canvas.trace('a', { direction: 'out', depth: 1 }); canvas.clearTrace(); expect(group.getAttribute('aria-description')).toBe('Custom');
  } finally { canvas.destroy(); host.remove(); }
});

it('replaces an edge listener during event dispatch without stale callbacks', () => {
  const host = document.createElement('div'); document.body.append(host); const next = vi.fn();
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 200, y: 0 } }], edges: [{ id: 'e', source: 'a', target: 'b' }] });
  const previous = vi.fn(() => canvas.graphState.updateEdge('e', { domAttributes: { onKeyup: next } }));
  try {
    canvas.graphState.updateEdge('e', { domAttributes: { onKeyup: previous } });
    const path = host.querySelector<SVGElement>('[data-edge-hit="e"]')!;
    path.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true })); path.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true }));
    expect(previous).toHaveBeenCalledOnce(); expect(next).toHaveBeenCalledOnce();
    canvas.destroy(); path.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true })); expect(next).toHaveBeenCalledOnce();
  } finally { canvas.destroy(); host.remove(); }
});

it('applies and updates default attributes while preserving edge overrides', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 200, y: 0 } }], edges: [{ id: 'one', source: 'a', target: 'b' }, { id: 'two', source: 'a', target: 'b', domAttributes: { 'data-host': 'override' } }] }, { defaultEdgeOptions: { domAttributes: { 'data-host': 'default' } } });
  try {
    const group = (id: string) => host.querySelector(`[data-edge-hit="${id}"]`)!.parentElement!;
    expect(group('one').getAttribute('data-host')).toBe('default'); expect(group('two').getAttribute('data-host')).toBe('override');
    canvas.setDefaultEdgeOptions({ domAttributes: { 'data-host': 'updated' } });
    expect(group('one').getAttribute('data-host')).toBe('updated'); expect(group('two').getAttribute('data-host')).toBe('override');
  } finally { canvas.destroy(); host.remove(); }
});

it('supports edge capture and once without allowing reserved event suffixes', () => {
  const host = document.createElement('div'); document.body.append(host); const calls: string[] = [];
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 200, y: 0 } }], edges: [{ id: 'e', source: 'a', target: 'b', domAttributes: { onKeyupCaptureOnce: () => calls.push('capture'), onKeyup: () => calls.push('bubble') } }] });
  try {
    const path = host.querySelector<SVGElement>('[data-edge-hit="e"]')!; path.addEventListener('keyup', () => calls.push('target'));
    path.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true })); path.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true }));
    expect(calls).toEqual(['capture', 'target', 'bubble', 'target', 'bubble']);
    expect(() => canvas.graphState.updateEdge('e', { domAttributes: { onClickCapture: () => {} } })).toThrow(/Unsupported edge DOM event/);
  } finally { canvas.destroy(); host.remove(); }
});

it('snapshots an edge listener array during reentrant updates and removes it on teardown', () => {
  const host = document.createElement('div'); document.body.append(host); const calls: string[] = [];
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 200, y: 0 } }], edges: [{ id: 'e', source: 'a', target: 'b' }] });
  try {
    canvas.graphState.updateEdge('e', { domAttributes: { 'on:HostEvent': [() => { calls.push('first'); canvas.graphState.updateEdge('e', { domAttributes: { 'on:HostEvent': [() => calls.push('replacement')] } }); }, () => calls.push('second')] } });
    const path = host.querySelector<SVGElement>('[data-edge-hit="e"]')!;
    path.dispatchEvent(new Event('HostEvent', { bubbles: true })); path.dispatchEvent(new Event('HostEvent', { bubbles: true })); expect(calls).toEqual(['first', 'second', 'replacement']);
    canvas.destroy(); path.dispatchEvent(new Event('HostEvent', { bubbles: true })); expect(calls).toEqual(['first', 'second', 'replacement']);
  } finally { canvas.destroy(); host.remove(); }
});

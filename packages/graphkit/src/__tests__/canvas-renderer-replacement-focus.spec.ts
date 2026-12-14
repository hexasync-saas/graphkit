// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvasRendererContext } from '../canvas.js';
import { createWorkflowRendererRegistry, type WorkflowRendererKind } from '../renderer-registry.js';

it.each(['node', 'edge', 'handle'] as const)('preserves host-directed focus when replacing a %s renderer', kind => {
  const host = document.createElement('div'); const outside = document.createElement('button'); document.body.append(host, outside);
  const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(() => {});
  const make = (focus: boolean) => (container: Element) => {
    const node = container.ownerDocument.createElementNS(container.namespaceURI!, container.namespaceURI === 'http://www.w3.org/2000/svg' ? 'g' : 'span');
    node.setAttribute('tabindex', '0'); container.append(node);
    if (focus) outside.focus();
    return { update() {}, dispose() {} };
  };
  registry.register(kind as WorkflowRendererKind, 'custom', make(false));
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'A', position: { x: 0, y: 0 }, ...(kind === 'node' ? { type: 'custom' } : {}), ...(kind === 'handle' ? { handles: [{ id: 'h', kind: 'source' as const, side: 'right' as const, type: 'custom' }] } : {}) },
    { id: 'b', label: 'B', position: { x: 300, y: 0 } },
  ], edges: [{ id: 'e', source: 'a', target: 'b', ...(kind === 'edge' ? { type: 'custom' } : {}) }] }, { renderers: registry, jumps: false });
  try {
    const selector = kind === 'node' ? '[data-renderer-node] [tabindex]' : kind === 'edge' ? '[data-renderer-edge] [tabindex]' : '[data-handle-id="h"] [tabindex]';
    const element = host.querySelector<HTMLElement | SVGElement>(selector)!; expect(element).not.toBeNull(); element.focus(); expect(document.activeElement).toBe(element);
    registry.register(kind as WorkflowRendererKind, 'custom', make(true));
    expect(document.activeElement).toBe(outside);
  } finally { canvas.destroy(); host.remove(); outside.remove(); }
});

it.each(['node', 'edge', 'handle'] as const)('keeps one newest %s renderer when disposal registers a replacement', kind => {
  const host = document.createElement('div'); document.body.append(host);
  const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(() => {});
  let nested = false; let newestDisposals = 0;
  const factory = (name: string) => (container: Element) => {
    const node = container.ownerDocument.createElementNS(container.namespaceURI!, container.namespaceURI === 'http://www.w3.org/2000/svg' ? 'text' : 'span');
    node.setAttribute('data-instance', name); container.append(node);
    return { update() {}, dispose() { if (name === 'newest') newestDisposals++; if (name === 'old' && !nested) { nested = true; registry.register(kind as WorkflowRendererKind, 'custom', factory('newest')); } } };
  };
  registry.register(kind as WorkflowRendererKind, 'custom', factory('old'));
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'A', position: { x: 0, y: 0 }, ...(kind === 'node' ? { type: 'custom' } : {}), ...(kind === 'handle' ? { handles: [{ id: 'h', kind: 'source' as const, side: 'right' as const, type: 'custom' }] } : {}) },
    { id: 'b', label: 'B', position: { x: 300, y: 0 } },
  ], edges: [{ id: 'e', source: 'a', target: 'b', ...(kind === 'edge' ? { type: 'custom' } : {}) }] }, { renderers: registry, jumps: false });
  try {
    registry.register(kind as WorkflowRendererKind, 'custom', factory('middle'));
    expect([...host.querySelectorAll('[data-instance]')].map(el => el.getAttribute('data-instance'))).toEqual(['newest']);
    expect(newestDisposals).toBe(0);
  } finally { canvas.destroy(); host.remove(); }
  expect(newestDisposals).toBe(1);
});

it('stops replacement when the old renderer destroys the canvas, preserving its disposal error', () => {
  const host = document.createElement('div'); document.body.append(host);
  const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(() => {});
  let canvas!: ReturnType<typeof createWorkflowCanvas>; const failure = new Error('dispose failed');
  registry.register('node', 'custom', () => ({ update() {}, dispose() { canvas.destroy(); throw failure; } }));
  canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', type: 'custom', label: 'A', position: { x: 0, y: 0 } }], edges: [] }, { renderers: registry, jumps: false });
  try {
    expect(() => registry.register('node', 'custom', () => ({ update() {}, dispose() {} }))).toThrow(failure);
    expect(host.querySelector('.graphkit-canvas')).toBeNull();
  } finally { host.remove(); }
});

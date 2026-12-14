// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvasRendererContext } from '../canvas.js';
import { createWorkflowRendererRegistry } from '../renderer-registry.js';
import { createWorkflowControlsOverlay } from '../controls-overlay.js';

it('uses the owned edge wrapper instead of a custom descendant attribute', () => {
  const host = document.createElement('div'); document.body.append(host);
  const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(() => {});
  let part!: SVGElement; let oldContainer!: SVGElement;
  registry.register('edge', 'custom', container => {
    oldContainer = container as SVGElement;
    part = document.createElementNS('http://www.w3.org/2000/svg', 'circle'); part.setAttribute('data-edge-id', 'other'); container.append(part);
    return { update() {}, dispose() {} };
  });
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 300, y: 0 } }], edges: [{ id: 'actual', source: 'a', target: 'b', type: 'custom' }, { id: 'other', source: 'a', target: 'b' }] }, { renderers: registry, jumps: false });
  const seen: string[] = []; canvas.on('edgeClick', event => { if (event.target.kind === 'edge') seen.push(event.target.edge.id); });
  part.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  expect(seen).toEqual(['actual']); expect(canvas.getSelectedEdges().map(edge => edge.id)).toEqual(['actual']);
  canvas.graphState.updateEdge('actual', { type: undefined });
  host.querySelector('.graphkit-canvas')!.append(oldContainer);
  part.dispatchEvent(new MouseEvent('click', { bubbles: true })); expect(seen).toEqual(['actual']);
  canvas.destroy(); host.remove();
});

it('does not attribute an open-shadow nested canvas click to its outer node', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }], edges: [] }, { jumps: false });
  const wrapper = host.querySelector<HTMLElement>('[data-node-id=a]')!; const custom = document.createElement('div'); wrapper.append(custom);
  const shadow = custom.attachShadow({ mode: 'open' }); const nested = document.createElement('div'); nested.className = 'graphkit-canvas'; shadow.append(nested);
  const target = document.createElement('span'); nested.append(target);
  const seen: string[] = []; let hostClicks = 0; canvas.on('nodeClick', event => { if (event.target.kind === 'node') seen.push(event.target.node.id); }); host.addEventListener('click', () => { hostClicks++; });
  target.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
  expect(seen).toEqual([]); expect(canvas.getSelectedNodes()).toHaveLength(0); expect(hostClicks).toBe(1);
  canvas.destroy(); host.remove();
});

it('ignores a forged control owner on an edge label', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 300, y: 0 } }], edges: [{ id: 'edge', source: 'a', target: 'b', label: 'Label' }] }, { jumps: false });
  const label = host.querySelector('[data-edge-label="edge"]')!; label.setAttribute('data-workflow-control-owner', 'a');
  const seen: string[] = []; canvas.on('nodeClick', () => seen.push('node')); canvas.on('edgeClick', () => seen.push('edge'));
  label.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  expect(seen).toEqual(['edge']);
  canvas.destroy(); host.remove();
});

it('does not claim controls belonging to an independent host overlay', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 300, y: 0 } }], edges: [] }, { jumps: false });
  const node = host.querySelector<HTMLElement>('[data-node-id="a"]')!; const overlay = createWorkflowControlsOverlay(node);
  const button = document.createElement('button'); overlay.mount('b', 'host', button, { bounds: { x: 0, y: 0, width: 10, height: 10 }, zIndex: 1 });
  const seen: string[] = []; let hostClicks = 0; canvas.on('nodeClick', event => { if (event.target.kind === 'node') seen.push(event.target.node.id); }); host.addEventListener('click', () => { hostClicks++; });
  button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  expect(seen).toEqual([]); expect(hostClicks).toBe(1);
  overlay.destroy(); canvas.destroy(); host.remove();
});

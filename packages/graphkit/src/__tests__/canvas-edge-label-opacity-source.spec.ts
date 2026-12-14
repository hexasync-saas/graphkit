// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowRendererRegistry, type WorkflowCanvasRendererContext } from '../index.js';
import { createWorkflowCanvas } from '../canvas.js';

it('applies the edge presentation opacity to the label and background during hover and trace', () => {
  const host = document.createElement('div'); document.body.append(host);
  const original = Object.getOwnPropertyDescriptor(SVGElement.prototype, 'getBBox');
  Object.defineProperty(SVGElement.prototype, 'getBBox', { configurable: true, value: () => ({ x: 0, y: 0, width: 40, height: 12 }) });
  const canvas = createWorkflowCanvas(host, { nodes: ['a', 'b', 'c', 'd'].map((id, i) => ({ id, label: id, position: { x: i * 300, y: 0 } })), edges: [
    { id: 'ab', source: 'a', target: 'b', label: 'AB', labelShowBg: true },
    { id: 'cd', source: 'c', target: 'd', label: 'CD', labelShowBg: true },
  ] }, { jumps: false });
  try {
    const path = host.querySelector<SVGElement>('[data-edge-id="cd"]')!;
    const label = host.querySelector<SVGElement>('[data-edge-label="cd"]')!;
    const background = host.querySelector<SVGElement>('[data-edge-label-background="cd"]')!;
    host.querySelector<HTMLElement>('[data-node-id="a"]')!.dispatchEvent(new Event('pointerenter'));
    expect(path.style.opacity).toBe('0.18'); expect(label.style.opacity).toBe('0.18'); expect(background.style.opacity).toBe('0.18');
    host.querySelector<HTMLElement>('[data-node-id="a"]')!.dispatchEvent(new Event('pointerleave'));
    canvas.trace('a', { direction: 'out', depth: 1 });
    expect(path.style.opacity).toBe('0.18'); expect(label.style.opacity).toBe('0.18'); expect(background.style.opacity).toBe('0.18');
    canvas.graphState.updateEdge('cd', { selected: true });
    expect(path.style.opacity).toBe(''); expect(label.style.opacity === '' || label.style.opacity === '1').toBe(true); expect(background.style.opacity === '' || background.style.opacity === '1').toBe(true);
  } finally { canvas.destroy(); host.remove(); if (original) Object.defineProperty(SVGElement.prototype, 'getBBox', original); else Reflect.deleteProperty(SVGElement.prototype, 'getBBox'); }
});


it('keeps a selected edge label fully visible when another trace is pinned', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: ['a','b','c','d'].map((id,i) => ({ id, label: id, position: { x: i * 300, y: 0 } })), edges: [{ id: 'ab', source: 'a', target: 'b' }, { id: 'cd', source: 'c', target: 'd', label: 'CD', selected: true }] }, { jumps: false });
  try {
    canvas.trace('a', { direction: 'out', depth: 1 });
    const label = host.querySelector<SVGElement>('[data-edge-label="cd"]')!; const path = host.querySelector<SVGElement>('[data-edge-id="cd"]')!;
    expect(path.style.opacity).toBe(''); expect(label.style.opacity === '' || label.style.opacity === '1').toBe(true);
  } finally { canvas.destroy(); host.remove(); }
});


it('keeps a custom label aligned with failure, hover and selected trace presentation', () => {
  const host = document.createElement('div'); document.body.append(host);
  const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(vi.fn());
  registry.register('edge-label', 'badge', container => { container.textContent = 'Badge'; return { update() {}, dispose() {} }; });
  const canvas = createWorkflowCanvas(host, { nodes: ['a','b','c','d'].map((id,i) => ({ id, label: id, position: { x: i * 300, y: 0 } })), edges: [{ id: 'ab', source: 'a', target: 'b' }, { id: 'cd', source: 'c', target: 'd', labelType: 'badge', variant: 'failure' }] }, { jumps: false, renderers: registry });
  try {
    const label = host.querySelector<SVGElement>('[data-renderer-edge-label="cd"]')!;
    expect(label.style.opacity).toBe('0.55');
    host.querySelector<HTMLElement>('[data-node-id="a"]')!.dispatchEvent(new Event('pointerenter')); expect(label.style.opacity).toBe('0.18');
    host.querySelector<HTMLElement>('[data-node-id="a"]')!.dispatchEvent(new Event('pointerleave'));
    canvas.trace('a', { direction: 'out', depth: 1 }); expect(label.style.opacity).toBe('0.18');
    canvas.graphState.updateEdge('cd', { selected: true }); expect(label.style.opacity === '' || label.style.opacity === '1').toBe(true);
  } finally { canvas.destroy(); host.remove(); }
});

it('exports a resting failure label consistently with its path without changing the live trace', async () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: ['a','b','c','d'].map((id,i) => ({ id, label: id, position: { x: i * 300, y: 0 } })), edges: [{ id: 'ab', source: 'a', target: 'b' }, { id: 'cd', source: 'c', target: 'd', label: 'Failure', variant: 'failure' }] }, { jumps: false });
  try {
    canvas.trace('a', { direction: 'out', depth: 1 });
    const liveLabel = host.querySelector<SVGElement>('[data-edge-label="cd"]')!; const before = liveLabel.style.opacity;
    const rasterize = vi.fn(async (_svg: string) => new Blob(['png'], { type: 'image/png' })); await canvas.exportPng({ rasterize });
    const exported = new DOMParser().parseFromString(rasterize.mock.calls[0]![0], 'image/svg+xml');
    const path = exported.querySelector<SVGElement>('[data-edge-id="cd"]')!; const label = exported.querySelector<SVGElement>('[data-edge-label="cd"]')!;
    expect(path.style.opacity).toBe('0.55'); expect(label.style.opacity).toBe('0.55'); expect(liveLabel.style.opacity).toBe(before);
  } finally { canvas.destroy(); host.remove(); }
});

it('restores host label opacity when hover emphasis ends', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: ['a','b','c','d'].map((id,i) => ({ id, label: id, position: { x: i * 300, y: 0 } })), edges: [{ id: 'ab', source: 'a', target: 'b' }, { id: 'cd', source: 'c', target: 'd', label: 'CD', labelStyle: { opacity: 0.7 } }] }, { jumps: false });
  try {
    const label = host.querySelector<SVGElement>('[data-edge-label="cd"]')!; const a = host.querySelector<HTMLElement>('[data-node-id="a"]')!;
    expect(label.style.opacity).toBe('0.7'); a.dispatchEvent(new Event('pointerenter')); expect(label.style.opacity).toBe('0.18');
    a.dispatchEvent(new Event('pointerleave')); expect(label.style.opacity).toBe('0.7');
  } finally { canvas.destroy(); host.remove(); }
});

it('restores opacity authored on a custom label renderer after hover', () => {
  const host = document.createElement('div'); document.body.append(host);
  const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(vi.fn());
  registry.register('edge-label', 'badge', container => { (container as SVGElement).style.opacity = '0.65'; return { update() {}, dispose() {} }; });
  const canvas = createWorkflowCanvas(host, { nodes: ['a','b','c','d'].map((id,i) => ({ id, label: id, position: { x: i * 300, y: 0 } })), edges: [{ id: 'ab', source: 'a', target: 'b' }, { id: 'cd', source: 'c', target: 'd', labelType: 'badge' }] }, { jumps: false, renderers: registry });
  try {
    const label = host.querySelector<SVGElement>('[data-renderer-edge-label="cd"]')!; const a = host.querySelector<HTMLElement>('[data-node-id="a"]')!;
    expect(label.style.opacity).toBe('0.65'); a.dispatchEvent(new Event('pointerenter')); expect(label.style.opacity).toBe('0.18');
    a.dispatchEvent(new Event('pointerleave')); expect(label.style.opacity).toBe('0.65');
  } finally { canvas.destroy(); host.remove(); }
});

it('preserves a host label opacity of zero in resting PNG export', async () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 300, y: 0 } }], edges: [{ id: 'ab', source: 'a', target: 'b', label: 'Hidden', labelStyle: { opacity: 0 } }] }, { jumps: false });
  try {
    const rasterize = vi.fn(async (_svg: string) => new Blob(['png'], { type: 'image/png' })); await canvas.exportPng({ rasterize });
    const exported = new DOMParser().parseFromString(rasterize.mock.calls[0]![0], 'image/svg+xml');
    expect(exported.querySelector<SVGElement>('[data-edge-label="ab"]')?.style.opacity).toBe('0');
  } finally { canvas.destroy(); host.remove(); }
});

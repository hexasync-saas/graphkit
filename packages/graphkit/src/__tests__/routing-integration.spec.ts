// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { createWorkflowCanvas, routeEdges } from '../index';

const hosts: HTMLElement[] = [];
afterEach(() => hosts.splice(0).forEach((host) => host.remove()));

it('renders edge labels and failure semantics through tracing and export', async () => {
  const host = document.createElement('div'); document.body.append(host); hosts.push(host);
  const canvas = createWorkflowCanvas(host, {
    nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 400, y: 0 } }],
    edges: [{ id: 'fail', source: 'a', target: 'b', label: 'Failure branch', variant: 'failure' }],
  }, { jumps: false });
  const path = host.querySelector<SVGPathElement>('[data-edge-id="fail"]')!;
  const label = host.querySelector<SVGTextElement>('[data-edge-label="fail"]')!;
  expect(label.textContent).toBe('Failure branch');
  expect(label.hasAttribute('x')).toBe(true);
  expect(path.getAttribute('stroke')).toBe('var(--graphkit-edge-failure, var(--bh-diagram-fail-stroke))');
  expect(path.getAttribute('stroke-dasharray')).toBe('5 4');
  canvas.trace('a', { direction: 'out', depth: 1 }); canvas.clearTrace();
  expect(path.getAttribute('stroke')).toBe('var(--graphkit-edge-failure, var(--bh-diagram-fail-stroke))');
  const rasterize = vi.fn(async (_svg: string, _w: number, _h: number) => new Blob(['png'], { type: 'image/png' }));
  await canvas.exportPng({ rasterize });
  expect(rasterize.mock.calls[0]![0]).toContain('Failure branch');
  const exported = new DOMParser().parseFromString(rasterize.mock.calls[0]![0], 'image/svg+xml');
  const edge = exported.querySelector<SVGPathElement>('[data-edge-id=fail]')!;
  expect(edge.style.stroke).toBe('var(--graphkit-edge-failure, var(--bh-diagram-fail-stroke))');
  const markerId = edge.getAttribute('marker-end')!.match(/^url\(#(.+)\)$/)![1]!;
  expect(exported.querySelector(`marker[id="${markerId}"] path`)?.getAttribute('stroke')).toBe('var(--graphkit-edge-failure, var(--bh-diagram-fail-stroke))');
  canvas.destroy();
});

it('renders routed paths with obstacles, pinned sides, parallel arrows and a self-loop', () => {
  const host = document.createElement('div');
  document.body.append(host); hosts.push(host);
  const nodes = [
    { id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 60 },
    { id: 'obstacle', label: 'O', position: { x: 140, y: 0 }, width: 100, height: 60 },
    { id: 'b', label: 'B', position: { x: 300, y: 0 }, width: 100, height: 60 },
  ];
  const edges = [
    { id: 'pin', source: 'a', target: 'b', sourcePort: 'bottom' as const, targetPort: 'top' as const },
    { id: 'parallel', source: 'a', target: 'b' },
    { id: 'loop', source: 'a', target: 'a' },
  ];
  const expected = routeEdges(nodes.map((node) => ({ id: node.id, x: node.position.x, y: node.position.y, w: node.width, h: node.height })), edges);
  const canvas = createWorkflowCanvas(host, { nodes, edges });
  for (const edge of edges) {
    expect(host.querySelector(`[data-edge-id="${edge.id}"]`)?.getAttribute('d')).toBe(expected.get(edge.id)?.path);
  }
  expect(expected.get('pin')?.sourceSide).toBe('bottom');
  expect(expected.get('pin')?.targetSide).toBe('top');
  expect(expected.get('loop')?.kind).toBe('self');
  expect(expected.get('pin')?.path).not.toBe(expected.get('parallel')?.path);
  canvas.destroy();
});

it('preserves non-cloneable caller metadata and isolates graph structure', () => {
  const host = document.createElement('div');
  document.body.append(host); hosts.push(host);
  const data = { action: () => 'ok', element: document.createElement('span') };
  const nodes = [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, data }];
  const canvas = createWorkflowCanvas(host, { nodes, edges: [] });
  const snapshot = canvas.getSnapshot();
  expect(snapshot.nodes[0]).not.toBe(nodes[0]);
  const copiedData = (snapshot.nodes[0] as typeof nodes[number]).data;
  expect(copiedData).not.toBe(data);
  expect(copiedData.action).toBe(data.action);
  expect(copiedData.element).toBe(data.element);
  copiedData.action = () => 'changed';
  expect(data.action()).toBe('ok');
  expect((canvas.getSnapshot().nodes[0] as typeof nodes[number]).data.action()).toBe('ok');
  canvas.destroy();
});

it('keeps blocked routes visible and renders the same outline used for shape routing', () => {
  const host = document.createElement('div');
  document.body.append(host); hosts.push(host);
  const canvas = createWorkflowCanvas(host, {
    nodes: [
      { id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 60, shape: 'diamond' },
      { id: 'b', label: 'B', position: { x: 300, y: 0 }, width: 100, height: 60 },
      { id: 'wall', label: 'Wall', position: { x: -100, y: -100 }, width: 600, height: 260 },
    ],
    edges: [{ id: 'blocked', source: 'a', target: 'b' }],
  });
  const path = host.querySelector('[data-edge-id="blocked"]');
  expect(path?.getAttribute('data-route-clear')).toBe('false');
  expect(path?.getAttribute('d')).toBeTruthy();
  expect(host.querySelector('[data-node-id="a"] [data-node-shape]')?.getAttribute('d')).toContain('L100,30');
  canvas.destroy();
});

it('moves a node in graph coordinates at the current zoom and reroutes connected paths', () => {
  const host = document.createElement('div');
  document.body.append(host); hosts.push(host);
  const canvas = createWorkflowCanvas(host, {
    nodes: [
      { id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 60 },
      { id: 'b', label: 'B', position: { x: 300, y: 0 }, width: 100, height: 60 },
    ],
    edges: [{ id: 'edge', source: 'a', target: 'b' }],
  });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
  root.dispatchEvent(new WheelEvent('wheel', { deltaY: -Math.log(2) * 1000, bubbles: true, cancelable: true }));
  const node = host.querySelector<HTMLElement>('[data-node-id="a"]')!;
  const before = host.querySelector('[data-edge-id="edge"]')?.getAttribute('d');
  node.dispatchEvent(new MouseEvent('pointerdown', { button: 0, clientX: 10, clientY: 10, bubbles: true }));
  node.dispatchEvent(new MouseEvent('pointermove', { clientX: 70, clientY: 50, bubbles: true }));
  node.dispatchEvent(new MouseEvent('pointerup', { clientX: 70, clientY: 50, bubbles: true }));
  expect(canvas.getSnapshot().nodes[0]?.position).toEqual({ x: 30, y: 20 });
  expect(node.style.left).toBe('30px');
  expect(node.getAttribute('aria-selected')).toBe('true');
  expect(host.querySelector('[data-edge-id="edge"]')?.getAttribute('d')).not.toBe(before);
  canvas.destroy();
});

it('restores a cancelled node drag', () => {
  const host = document.createElement('div');
  document.body.append(host); hosts.push(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 4, y: 8 } }], edges: [] });
  const node = host.querySelector<HTMLElement>('[data-node-id="a"]')!;
  node.dispatchEvent(new MouseEvent('pointerdown', { button: 0, clientX: 0, clientY: 0, bubbles: true }));
  node.dispatchEvent(new MouseEvent('pointermove', { clientX: 20, clientY: 30, bubbles: true }));
  expect(node.style.left).toBe('24px');
  expect(node.style.top).toBe('38px');
  expect(canvas.getSnapshot().nodes[0]?.position).toEqual({ x: 4, y: 8 });
  node.dispatchEvent(new MouseEvent('pointercancel', { bubbles: true }));
  expect(canvas.getSnapshot().nodes[0]?.position).toEqual({ x: 4, y: 8 });
  expect(node.style.left).toBe('4px');
  canvas.destroy();
});

it('coalesces drag reroutes and flushes the final route on pointer up', () => {
  const host = document.createElement('div');
  document.body.append(host); hosts.push(host);
  const scheduled = vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(123);
  const cancelled = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});
  try {
    const canvas = createWorkflowCanvas(host, {
      nodes: [
        { id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 60 },
        { id: 'b', label: 'B', position: { x: 300, y: 0 }, width: 100, height: 60 },
      ], edges: [{ id: 'edge', source: 'a', target: 'b' }],
    });
    const node = host.querySelector<HTMLElement>('[data-node-id="a"]')!;
    const path = host.querySelector('[data-edge-id="edge"]')!;
    const before = path.getAttribute('d');
    node.dispatchEvent(new MouseEvent('pointerdown', { button: 0, bubbles: true }));
    node.dispatchEvent(new MouseEvent('pointermove', { clientX: 20, bubbles: true }));
    node.dispatchEvent(new MouseEvent('pointermove', { clientX: 40, bubbles: true }));
    expect(scheduled).toHaveBeenCalledTimes(1);
    expect(path.getAttribute('d')).toBe(before);
    node.dispatchEvent(new MouseEvent('pointerup', { clientX: 40, bubbles: true }));
    expect(cancelled).toHaveBeenCalledWith(123);
    expect(host.querySelector('[data-edge-id="edge"]')?.getAttribute('d')).not.toBe(before);
    canvas.destroy();
  } finally { scheduled.mockRestore(); cancelled.mockRestore(); }
});

it('keeps rendered routes equal to the full router when edges are added, reordered and removed', () => {
  const host = document.createElement('div'); document.body.append(host); hosts.push(host);
  const nodes = [
    { id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 80, height: 50 },
    { id: 'b', label: 'B', position: { x: 250, y: 0 }, width: 80, height: 50 },
    { id: 'c', label: 'C', position: { x: 500, y: 100 }, width: 80, height: 50 },
  ];
  const ab = { id: 'ab', source: 'a', target: 'b' }; const loop = { id: 'loop', source: 'a', target: 'a' }; const bc = { id: 'bc', source: 'b', target: 'c' };
  const canvas = createWorkflowCanvas(host, { nodes, edges: [ab] }, { jumps: false });
  for (const edges of [[ab, loop, bc], [bc, loop, ab], [bc, ab], [ab]]) {
    canvas.setGraph({ nodes, edges });
    const routes = routeEdges(nodes.map(node => ({ id: node.id, x: node.position.x, y: node.position.y, w: node.width, h: node.height })), edges);
    for (const edge of edges) expect(host.querySelector(`[data-edge-id="${edge.id}"]`)?.getAttribute('d')).toBe(routes.get(edge.id)?.path);
    if (!edges.includes(loop)) expect(host.querySelector('[data-edge-id="loop"]')).toBeNull();
  }
  canvas.destroy();
});

it('preserves a CSS-defined custom tone and failure cue in exported graph', async () => {
  const host = document.createElement('div'); document.body.append(host); hosts.push(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 300, y: 0 } }], edges: [{ id: 'e', source: 'a', target: 'b', tone: 'violet', variant: 'failure', label: 'Retry', labelShowBg: true }] }, { jumps: false });
  try {
    let svg = ''; await canvas.exportPng({ rasterize: async text => { svg = text; return new Blob(['png'], { type: 'image/png' }); } });
    const exported = new DOMParser().parseFromString(svg, 'image/svg+xml');
    const edge = exported.querySelector<SVGPathElement>('[data-edge-id="e"]')!;
    expect(edge.style.stroke).toBe('var(--graphkit-edge-tone-violet, var(--graphkit-edge-failure, var(--bh-diagram-fail-stroke)))');
    expect(edge.style.strokeDasharray).toBe('var(--graphkit-edge-tone-violet-dash, none)'); expect(edge.style.opacity).toBe('0.55');
    expect(exported.querySelector<SVGElement>('[data-edge-label="e"]')?.style.opacity).toBe('0.55');
    expect(exported.querySelector<SVGElement>('[data-edge-failure="e"]')?.style.opacity).toBe('1');
  } finally { canvas.destroy(); }
});

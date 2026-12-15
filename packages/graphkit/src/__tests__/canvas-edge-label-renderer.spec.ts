// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowCanvas, createWorkflowRendererRegistry, type WorkflowCanvasRendererContext, type WorkflowCanvasEdge } from '../index.js';

it('mounts an edge label independently of its built-in path, updates it and exports it', async () => {
  const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(vi.fn()); const updates: WorkflowCanvasRendererContext[] = []; const dispose = vi.fn();
  registry.register('edge-label', 'badge', (container, context) => {
    const text = document.createElementNS('http://www.w3.org/2000/svg', 'text'); text.textContent = 'Badge'; container.append(text); updates.push(context);
    return { update(next) { updates.push(next); }, dispose };
  });
  const host = document.createElement('div'); document.body.append(host);
  const edge = { id: 'e', source: 'a', target: 'b', label: 'fallback', labelType: 'badge' } as WorkflowCanvasEdge;
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 300, y: 100 } }], edges: [edge] }, { renderers: registry });
  const slot = host.querySelector('[data-renderer-edge-label="e"]')!; expect(slot.textContent).toBe('Badge');
  expect(host.querySelector('[data-edge-id="e"]')?.getAttribute('d')).toBeTruthy();
  expect(host.querySelector<SVGElement>('[data-edge-label="e"]')?.style.display).toBe('none');
  const previous = updates.at(-1)!.geometry; canvas.graphState.updateNode('b', { position: { x: 400, y: 200 } }); expect(updates.at(-1)!.geometry).not.toEqual(previous);
  const rasterize = vi.fn(async (_svg: string) => new Blob(['png'], { type: 'image/png' })); await canvas.exportPng({ rasterize }); expect(rasterize.mock.calls[0]![0]).toContain('Badge');
  canvas.graphState.updateEdge('e', { labelType: undefined }); expect(dispose).toHaveBeenCalledTimes(1); expect(host.querySelector('[data-renderer-edge-label="e"]')).toBeNull();
  expect(host.querySelector<SVGElement>('[data-edge-label="e"]')?.style.display).not.toBe('none'); canvas.destroy(); host.remove();
});

it('lets an interactive label use its keyboard without selecting the edge', () => {
  const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(vi.fn());
  registry.register('edge-label', 'button', (container) => { const foreign = document.createElementNS('http://www.w3.org/2000/svg', 'foreignObject'); const button = document.createElement('button'); button.textContent = 'Action'; foreign.append(button); container.append(foreign); return { update() {}, dispose() {} }; });
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 300, y: 0 } }], edges: [{ id: 'e', source: 'a', target: 'b', labelType: 'button' } as WorkflowCanvasEdge] }, { renderers: registry });
  const button = host.querySelector<HTMLButtonElement>('[data-renderer-edge-label="e"] button')!; const action = vi.fn(); button.addEventListener('click', action); button.click();
  expect(action).toHaveBeenCalledOnce(); expect(canvas.graphState.getSnapshot().edges[0]?.selected).not.toBe(true); canvas.destroy(); host.remove();
});

it('reconciles late registration, replacement, unregistration and canvas destruction', () => {
  const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(vi.fn()); const disposed: string[] = [];
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 300, y: 0 } }], edges: [{ id: 'e', source: 'a', target: 'b', label: 'fallback', labelType: 'badge' } as WorkflowCanvasEdge] }, { renderers: registry });
  expect(host.querySelector<SVGElement>('[data-edge-label="e"]')?.style.display).not.toBe('none');
  const factory = (name: string) => (container: Element) => { container.textContent = name; return { update() {}, dispose() { disposed.push(name); } }; };
  registry.register('edge-label', 'badge', factory('first')); expect(host.querySelector('[data-renderer-edge-label="e"]')?.textContent).toBe('first');
  const unregister = registry.register('edge-label', 'badge', factory('second')); expect(disposed).toEqual(['first']);
  expect(host.querySelector('[data-renderer-edge-label="e"]')?.textContent).toBe('second'); unregister(); expect(disposed).toEqual(['first', 'second']);
  expect(host.querySelector('[data-renderer-edge-label="e"]')).toBeNull(); expect(host.querySelector<SVGElement>('[data-edge-label="e"]')?.style.display).not.toBe('none');
  registry.register('edge-label', 'badge', factory('third')); canvas.destroy(); expect(disposed).toEqual(['first', 'second', 'third']); host.remove();
});

it('does not mount a label renderer when a custom edge renderer owns the edge', () => {
  const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(vi.fn()); const labelFactory = vi.fn(() => ({ update() {}, dispose() {} }));
  registry.register('edge', 'custom', container => { container.textContent = 'Custom edge'; return { update() {}, dispose() {} }; });
  registry.register('edge-label', 'badge', labelFactory); const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 300, y: 0 } }], edges: [{ id: 'e', source: 'a', target: 'b', type: 'custom', labelType: 'badge' } as WorkflowCanvasEdge] }, { renderers: registry });
  expect(labelFactory).not.toHaveBeenCalled(); expect(host.querySelector('[data-renderer-edge="e"]')?.textContent).toBe('Custom edge'); canvas.destroy(); host.remove();
});

it('returns focus to the edge when its focused label renderer is removed', () => {
  const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(vi.fn());
  registry.register('edge-label', 'button', container => { const foreign = document.createElementNS('http://www.w3.org/2000/svg', 'foreignObject'); const button = document.createElement('button'); foreign.append(button); container.append(foreign); return { update() {}, dispose() {} }; });
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 300, y: 0 } }], edges: [{ id: 'e', source: 'a', target: 'b', labelType: 'button' }] }, { renderers: registry });
  const button = host.querySelector<HTMLButtonElement>('[data-renderer-edge-label="e"] button')!; button.focus(); expect(document.activeElement).toBe(button);
  canvas.graphState.updateEdge('e', { labelType: undefined }); expect(document.activeElement).toBe(host.querySelector('[data-edge-hit="e"]')); canvas.destroy(); host.remove();
});

it('preserves focus chosen by a reentrant label dispose callback', () => {
  const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(vi.fn());
  const outside = document.createElement('button'); document.body.append(outside);
  const host = document.createElement('div'); document.body.append(host);
  let canvas!: ReturnType<typeof createWorkflowCanvas>; let count = 0;
  registry.register('edge-label', 'button', container => {
    const foreign = document.createElementNS('http://www.w3.org/2000/svg', 'foreignObject');
    const button = document.createElement('button'); foreign.append(button); container.append(foreign);
    return { update() {}, dispose() { count++; outside.focus(); canvas.graphState.updateNode('a', { label: 'Updated' }); } };
  });
  canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 300, y: 0 } }], edges: [{ id: 'e', source: 'a', target: 'b', labelType: 'button' }] }, { renderers: registry });
  host.querySelector<HTMLButtonElement>('[data-renderer-edge-label="e"] button')!.focus();
  canvas.graphState.updateEdge('e', { labelType: undefined });
  expect(count).toBe(1); expect(document.activeElement).toBe(outside);
  canvas.destroy(); host.remove(); outside.remove();
});

it('selects from noninteractive custom label content and preserves interactive host actions', () => {
  const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(vi.fn());
  registry.register('edge-label', 'action', container => {
    const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect'); container.append(rect);
    const foreign = document.createElementNS('http://www.w3.org/2000/svg', 'foreignObject');
    const button = document.createElement('button'); foreign.append(button); container.append(foreign);
    return { update() {}, dispose() {} };
  });
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 300, y: 0 } }], edges: [{ id: 'e', source: 'a', target: 'b', labelType: 'action' }] }, { renderers: registry });
  const edgeEvents: string[] = []; const action = vi.fn(); const edgeContext = vi.fn();
  canvas.on('edgeClick', event => { if (event.target.kind === 'edge') edgeEvents.push(event.target.edge.id); }); canvas.on('edgeContextMenu', edgeContext);
  const button = host.querySelector<HTMLButtonElement>('[data-renderer-edge-label=e] button')!; button.addEventListener('click', action);
  try {
    button.click(); button.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true })); button.dispatchEvent(new KeyboardEvent('keydown', { key: 'ContextMenu', bubbles: true })); expect(action).toHaveBeenCalledOnce(); expect(edgeEvents).toEqual([]); expect(edgeContext).not.toHaveBeenCalled(); expect(canvas.getSelectedEdges()).toEqual([]);
    host.querySelector('[data-renderer-edge-label=e] rect')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(edgeEvents).toEqual(['e']); expect(canvas.getSelectedEdges().map(edge => edge.id)).toEqual(['e']);
  } finally { canvas.destroy(); host.remove(); }
});

it.each(['open', 'closed'] as const)('preserves custom label button action inside a %s shadow root', mode => {
  const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(vi.fn()); let button!: HTMLButtonElement;
  registry.register('edge-label', 'action', container => {
    const foreign = document.createElementNS('http://www.w3.org/2000/svg', 'foreignObject');
    const owner = document.createElement('div'); if (mode === 'closed') owner.dataset.noDrag = '';
    const shadow = owner.attachShadow({ mode }); button = document.createElement('button'); shadow.append(button); foreign.append(owner); container.append(foreign);
    return { update() {}, dispose() {} };
  });
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 300, y: 0 } }], edges: [{ id: 'e', source: 'a', target: 'b', labelType: 'action' }] }, { renderers: registry });
  const edgeEvents = vi.fn(), action = vi.fn(); canvas.on('edgeClick', edgeEvents); button.addEventListener('click', action);
  try { button.click(); expect(action).toHaveBeenCalledOnce(); expect(edgeEvents).not.toHaveBeenCalled(); expect(canvas.getSelectedEdges()).toEqual([]); }
  finally { canvas.destroy(); host.remove(); }
});

it('proposes custom label selection without mutating controlled edges', () => {
  const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(vi.fn());
  registry.register('edge-label', 'badge', container => { container.append(document.createElementNS('http://www.w3.org/2000/svg', 'rect')); return { update() {}, dispose() {} }; });
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 300, y: 0 } }], edges: [{ id: 'e', source: 'a', target: 'b', labelType: 'badge' }] }, { renderers: registry, controlled: { edges: true } });
  const proposals: string[] = []; canvas.graphState.subscribeProposals(proposal => proposals.push(proposal.collection));
  try {
    host.querySelector('[data-renderer-edge-label=e] rect')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(canvas.getSelectedEdges()).toEqual([]); expect(proposals).toContain('edges');
  } finally { canvas.destroy(); host.remove(); }
});

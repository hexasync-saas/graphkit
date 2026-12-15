// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvasRendererContext } from '../canvas.js';
import { createWorkflowRendererRegistry } from '../renderer-registry.js';

const nodes = [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 200, y: 0 } }];
const edges = [{ id: 'e', source: 'a', target: 'b' }];
it.each(['light', 'open', 'closed'] as const)('focus falls back when the focused node or edge is removed in %s', mode => {
  const host = document.createElement('div'); document.body.append(host);
  const tree = mode === 'light' ? host : host.attachShadow({ mode }); const mount = document.createElement('div'); tree.append(mount);
  const canvas = createWorkflowCanvas(mount, { nodes, edges }); const root = mount.querySelector<HTMLElement>('.graphkit-canvas')!;
  const active = () => mode === 'light' ? document.activeElement : (tree as ShadowRoot).activeElement;
  try {
    const node = mount.querySelector<HTMLElement>('[data-node-id="a"]')!; node.focus(); expect(active()).toBe(node);
    canvas.setGraph({ nodes: [nodes[1]!], edges: [] }); expect(active()).toBe(root);
    canvas.setGraph({ nodes, edges }); const hit = mount.querySelector<SVGElement>('[data-edge-hit="e"]')!; hit.focus(); expect(active()).toBe(hit);
    canvas.setGraph({ nodes, edges: [] }); expect(active()).toBe(root);
  } finally { canvas.destroy(); host.remove(); }
});

it.each(['light', 'open', 'closed'] as const)('keeps host focus during renderer disposal in %s', mode => {
  const host = document.createElement('div'); document.body.append(host);
  const tree = mode === 'light' ? host : host.attachShadow({ mode }); const mount = document.createElement('div'); const external = document.createElement('button'); tree.append(mount, external);
  const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(() => {});
  registry.register('node', 'custom', container => {
    const child = document.createElement('button'); container.append(child);
    return { update() {}, dispose() { external.focus(); } };
  });
  const canvas = createWorkflowCanvas(mount, { nodes: [{ ...nodes[0]!, type: 'custom' }], edges: [] }, { renderers: registry });
  const active = () => mode === 'light' ? document.activeElement : (tree as ShadowRoot).activeElement;
  try {
    const button = mount.querySelector<HTMLButtonElement>('[data-renderer-node] button')!; button.focus(); expect(active()).toBe(button);
    canvas.setGraph({ nodes: [], edges: [] }); expect(active()).toBe(external);
  } finally { canvas.destroy(); host.remove(); }
});

it.each(['light', 'open', 'closed'] as const)('falls back for an element made nonfocusable, and preserves unrelated focus, in %s', mode => {
  const host = document.createElement('div'); document.body.append(host);
  const tree = mode === 'light' ? host : host.attachShadow({ mode }); const mount = document.createElement('div'); tree.append(mount);
  const canvas = createWorkflowCanvas(mount, { nodes, edges }); const root = mount.querySelector<HTMLElement>('.graphkit-canvas')!;
  const active = () => mode === 'light' ? document.activeElement : (tree as ShadowRoot).activeElement;
  try {
    const node = mount.querySelector<HTMLElement>('[data-node-id="a"]')!; node.focus();
    canvas.setGraph({ nodes: [nodes[0]!, { ...nodes[1]!, label: 'Changed' }], edges }); expect(active()).toBe(node);
    canvas.setGraph({ nodes: [{ ...nodes[0]!, focusable: false }, nodes[1]!], edges }); expect(active()).toBe(root);
    const hit = mount.querySelector<SVGElement>('[data-edge-hit="e"]')!; hit.focus();
    canvas.setGraph({ nodes, edges: [{ ...edges[0]!, focusable: false }] }); expect(active()).toBe(root);
  } finally { canvas.destroy(); host.remove(); }
});

it('retains a graph update made reentrantly when the focus fallback runs', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes, edges }); const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
  try {
    host.querySelector<HTMLElement>('[data-node-id="a"]')!.focus();
    root.addEventListener('focus', () => canvas.setGraph({ nodes: [{ ...nodes[1]!, label: 'Newest' }], edges: [] }), { once: true });
    canvas.setGraph({ nodes: [nodes[1]!], edges: [] });
    expect(canvas.getSnapshot().nodes[0]?.label).toBe('Newest');
    expect(host.querySelector('[data-node-id="b"]')?.textContent).toContain('Newest');
  } finally { canvas.destroy(); host.remove(); }
});

it.each(['light', 'open', 'closed'] as const)('falls back on custom edge removal while respecting host focus in %s', mode => {
  const host = document.createElement('div'); document.body.append(host);
  const tree = mode === 'light' ? host : host.attachShadow({ mode }); const mount = document.createElement('div'); const external = document.createElement('button'); tree.append(mount, external);
  const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(() => {}); let hostFocus = false;
  registry.register('edge', 'custom', container => {
    const foreign = document.createElementNS('http://www.w3.org/2000/svg', 'foreignObject'); const button = document.createElement('button'); foreign.append(button); container.append(foreign);
    return { update() {}, dispose() { if (hostFocus) external.focus(); } };
  });
  const edge = { ...edges[0]!, type: 'custom' }; const canvas = createWorkflowCanvas(mount, { nodes, edges: [edge] }, { renderers: registry });
  const root = mount.querySelector<HTMLElement>('.graphkit-canvas')!;
  const active = () => mode === 'light' ? document.activeElement : (tree as ShadowRoot).activeElement;
  try {
    let button = mount.querySelector<HTMLButtonElement>('[data-renderer-edge] button')!; button.focus(); expect(active()).toBe(button);
    canvas.setGraph({ nodes, edges: [] }); expect(active()).toBe(root);
    canvas.setGraph({ nodes, edges: [edge] }); button = mount.querySelector<HTMLButtonElement>('[data-renderer-edge] button')!; button.focus();
    hostFocus = true; canvas.setGraph({ nodes, edges: [] }); expect(active()).toBe(external);
  } finally { canvas.destroy(); host.remove(); }
});

it('keeps an edge reintroduced by its renderer disposal', () => {
  const host = document.createElement('div'); document.body.append(host);
  const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(() => {}); let canvas: ReturnType<typeof createWorkflowCanvas>; let disposals = 0;
  const edge = { ...edges[0]!, type: 'custom' };
  registry.register('edge', 'custom', container => { container.textContent = 'Custom'; return { update() {}, dispose() { if (++disposals === 1) canvas.setGraph({ nodes, edges: [{ ...edge, label: 'Newest' }] }); } }; });
  canvas = createWorkflowCanvas(host, { nodes, edges: [edge] }, { renderers: registry });
  try {
    canvas.setGraph({ nodes, edges: [] });
    expect(canvas.getSnapshot().edges[0]?.label).toBe('Newest'); expect(host.querySelector('[data-renderer-edge="e"]')).not.toBeNull(); expect(disposals).toBe(1);
  } finally { canvas.destroy(); host.remove(); }
});

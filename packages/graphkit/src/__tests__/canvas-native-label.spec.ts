// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvasRendererContext } from '../canvas.js';
import { createWorkflowRendererRegistry } from '../renderer-registry.js';

it('keeps a native label click owned by its control instead of selecting the node', () => {
  const host = document.createElement('div'); document.body.append(host); const renderers = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(() => {}); const bubbled = vi.fn();
  renderers.register('node', 'custom', container => { container.innerHTML = '<label for="node-check">Toggle</label><input id="node-check" type="checkbox">'; return { update() {}, dispose() {} }; });
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', type: 'custom', label: 'A', position: { x: 0, y: 0 } }], edges: [] }, { renderers });
  try { const label = host.querySelector('label')!; host.addEventListener('click', bubbled); label.click(); expect(host.querySelector<HTMLInputElement>('input')!.checked).toBe(true); expect(canvas.getSnapshot().nodes[0]!.selected).not.toBe(true); expect(bubbled).toHaveBeenCalled(); }
  finally { canvas.destroy(); host.remove(); }
});

it.each(['light', 'open'] as const)('selects a node from a plain label in %s DOM and respects later control association', mode => {
  const host = document.createElement('div'); document.body.append(host);
  const renderers = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(() => {});
  let label!: HTMLLabelElement; let input!: HTMLInputElement;
  renderers.register('node', 'custom', container => {
    const tree = mode === 'open' ? container.attachShadow({ mode: 'open' }) : container;
    label = document.createElement('label'); label.textContent = 'Status'; tree.append(label);
    input = document.createElement('input'); input.id = 'dynamic-label-control'; tree.append(input);
    return { update() {}, dispose() {} };
  });
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', type: 'custom', label: 'A', position: { x: 0, y: 0 } }], edges: [] }, { renderers });
  try {
    label.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    expect(canvas.getSnapshot().nodes[0]!.selected).toBe(true);
    canvas.graphState.updateNode('a', { selected: false });
    label.htmlFor = input.id;
    label.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    expect(canvas.getSnapshot().nodes[0]!.selected).not.toBe(true);
  } finally { canvas.destroy(); host.remove(); }
});

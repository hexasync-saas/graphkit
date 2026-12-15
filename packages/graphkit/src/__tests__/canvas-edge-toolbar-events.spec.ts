// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';
import { bindWorkflowEdgeToolbar } from '../edge-toolbar-binding.js';

it('does not report edge-toolbar input as node input when node and edge share an ID', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'same', label: 'Same', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 300, y: 0 } }], edges: [{ id: 'same', source: 'same', target: 'b', selected: true }] }, { jumps: false });
  const nodeClick = vi.fn(); const nodeMove = vi.fn(); const action = vi.fn(); canvas.on('nodeClick', nodeClick); canvas.on('nodeMouseMove', nodeMove);
  const binding = bindWorkflowEdgeToolbar(canvas, 'same', container => { const button = document.createElement('button'); button.textContent = 'Edge action'; button.addEventListener('click', action); container.append(button); return { update() {}, dispose() {} }; }, { visible: true, anchor: { x: 20, y: 20 } });
  try {
    const button = host.querySelector<HTMLButtonElement>('[data-workflow-control-key="edge-toolbar"] button')!;
    button.dispatchEvent(new MouseEvent('pointermove', { bubbles: true })); button.click();
    expect(action).toHaveBeenCalledOnce(); expect(nodeClick).not.toHaveBeenCalled(); expect(nodeMove).not.toHaveBeenCalled();
    host.querySelector<HTMLElement>('[data-node-id="same"]')!.click(); expect(nodeClick).toHaveBeenCalledOnce();
  } finally { binding.destroy(); canvas.destroy(); host.remove(); }
});

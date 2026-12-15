// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

it('updates enabled resize positions without replacing an unchanged focused handle', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 10, y: 10 }, width: 100, height: 80, selected: true, resizable: true, resizeControls: { handles: ['nw', 'se'], lines: ['e'] } }], edges: [] });
  try {
    const handles = () => [...host.querySelectorAll<HTMLButtonElement>('[data-resize-handle]')].filter(item => !item.hidden);
    const lines = () => [...host.querySelectorAll<HTMLElement>('[data-resize-line]')].filter(item => !item.hidden);
    expect(handles().map(item => item.dataset.resizeHandle).sort()).toEqual(['nw', 'se']);
    expect(lines().map(item => item.dataset.resizeLine)).toEqual(['e']);
    const retained = handles().find(item => item.dataset.resizeHandle === 'nw')!; retained.focus();
    canvas.graphState.updateNode('a', { resizeControls: { handles: ['nw'], lines: [] } });
    expect(handles()).toEqual([retained]); expect(document.activeElement).toBe(retained); expect(lines()).toHaveLength(0);
    canvas.graphState.updateNode('a', { resizeControls: undefined });
    expect(handles()).toHaveLength(8); expect(lines()).toHaveLength(4);
  } finally { canvas.destroy(); host.remove(); }
});

it('rejects unsupported resize positions without changing graph state', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, resizable: true }], edges: [] });
  try {
    expect(() => canvas.graphState.updateNode('a', { resizeControls: { handles: ['bogus'] } } as never)).toThrow(/resize controls/i);
    expect(canvas.graphState.getNode('a')?.resizeControls).toBeUndefined();
  } finally { canvas.destroy(); host.remove(); }
});

it.each(['handle', 'line'] as const)('cancels a resize when its active %s is disabled', kind => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 10, y: 10 }, width: 100, height: 80, selected: true, resizable: true }], edges: [] });
  const pointer = (type: string, x: number) => { const event = new MouseEvent(type, { bubbles: true, button: 0, clientX: x }); Object.defineProperty(event, 'pointerId', { value: 3 }); return event; };
  try {
    const events: string[] = []; canvas.on('resize', event => { if (event.type === 'resizeEnd') events.push(event.outcome ?? ''); });
    const control = host.querySelector<HTMLElement>(kind === 'handle' ? '[data-resize-handle=e]' : '[data-resize-line=e]')!;
    control.dispatchEvent(pointer('pointerdown', 0));
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
    root.dispatchEvent(pointer('pointermove', 10));
    canvas.graphState.updateNode('a', { resizeControls: kind === 'handle' ? { handles: [] } : { lines: [] } });
    root.dispatchEvent(pointer('pointerup', 10));
    expect(events).toEqual(['cancelled']); expect(canvas.getSnapshot().nodes[0]!.width).toBe(100);
  } finally { canvas.destroy(); host.remove(); }
});

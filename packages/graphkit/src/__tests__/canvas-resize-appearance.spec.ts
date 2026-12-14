// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

it('applies, updates and removes host resize appearance without replacing controls or changing hit ownership', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 10, y: 10 }, width: 100, height: 80, selected: true, resizable: true, resizeAppearance: { color: 'red', handleClassName: 'host-handle', lineClassName: 'host-line', handleStyle: { backgroundColor: 'orange', pointerEvents: 'auto' }, lineStyle: { borderColor: 'blue', pointerEvents: 'auto' } } }], edges: [] });
  try {
    const button = host.querySelector<HTMLButtonElement>('[data-resize-handle=nw]')!; button.focus();
    const handle = () => button.querySelector<HTMLElement>('[data-resize-decoration=handle]');
    const lines = () => [...host.querySelectorAll<HTMLElement>('[data-resize-decoration=line]')];
    expect(handle()?.className).toBe('host-handle'); expect(handle()?.style.backgroundColor).toBe('orange'); expect(handle()?.style.pointerEvents).toBe('none');
    expect(lines()).toHaveLength(4); expect(lines().every(line => line.className === 'host-line' && line.style.borderColor === 'blue' && line.style.pointerEvents === 'none')).toBe(true);
    canvas.graphState.updateNode('a', { resizeAppearance: { color: 'green' } });
    expect(host.querySelector('[data-resize-handle=nw]')).toBe(button); expect(document.activeElement).toBe(button);
    expect(handle()?.className).toBe(''); expect(handle()?.style.backgroundColor).toBe('green'); expect(lines().every(line => line.style.borderColor === 'green')).toBe(true);
    canvas.graphState.updateNode('a', { resizeAppearance: undefined });
    expect(handle()).toBeNull(); expect(lines()).toHaveLength(0); expect(button.getAttribute('aria-label')).toContain('Resize A');
  } finally { canvas.destroy(); host.remove(); }
});

it('rejects invalid resize appearance without committing a graph update', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, resizable: true }], edges: [] });
  try {
    expect(() => canvas.graphState.updateNode('a', { resizeAppearance: { color: '' } })).toThrow(/resize appearance/i);
    expect(canvas.graphState.getNode('a')?.resizeAppearance).toBeUndefined();
    expect(() => canvas.graphState.updateNode('a', { resizeAppearance: { handleClassName: 'bad\nclass' } })).toThrow(/resize appearance/i);
  } finally { canvas.destroy(); host.remove(); }
});

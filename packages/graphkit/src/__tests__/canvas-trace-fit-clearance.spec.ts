// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvas } from '../canvas.js';

const fixtures: Array<{ canvas: WorkflowCanvas; host: HTMLElement }> = [];
function setup(navigation?: { topInset?: number; traceBarHeight?: number; controlled?: boolean; request?: () => 'defer' }) {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 60 },
    { id: 'b', label: 'B', position: { x: 1000, y: 700 }, width: 100, height: 60 },
  ], edges: [] }, { navigation });
  fixtures.push({ canvas, host }); const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
  Object.defineProperties(root, { clientWidth: { value: 800 }, clientHeight: { value: 600 } });
  vi.spyOn(root, 'getBoundingClientRect').mockReturnValue({ top: 100, left: 0, bottom: 700, right: 800, width: 800, height: 600, x: 0, y: 100, toJSON() {} });
  const bar = host.querySelector<HTMLElement>('[data-workflow-trace]')!; let height = 80;
  vi.spyOn(bar, 'getBoundingClientRect').mockImplementation(() => ({ top: 110, left: 0, bottom: 110 + height, right: 200, width: 200, height, x: 0, y: 110, toJSON() {} }));
  return { canvas, root, bar, resizeBar(value: number) { height = value; } };
}
afterEach(() => { for (const f of fixtures.splice(0)) { f.canvas.destroy(); f.host.remove(); } vi.restoreAllMocks(); });

describe('fit clearance for trace controls', () => {
  it('measures the visible trace again on fit and honours hiding and wrapping without changing the current viewport', () => {
    const f = setup(); f.canvas.fitView(); const withoutTrace = f.canvas.getViewport();
    f.canvas.trace('a', { direction: 'out', depth: 'all' }); expect(f.canvas.getViewport()).toEqual(withoutTrace);
    f.canvas.fitView(); const oneRow = f.canvas.getViewport(); expect(oneRow).not.toEqual(withoutTrace);
    f.resizeBar(150); f.canvas.fitView(); const wrapped = f.canvas.getViewport(); expect(wrapped).not.toEqual(oneRow);
    f.canvas.setComposition({ trace: { visible: false } }); expect(f.canvas.getViewport()).toEqual(wrapped);
    f.canvas.fitView(); expect(f.canvas.getViewport()).toEqual(withoutTrace);
  });
  it('honours an explicit zero trace height and does not add the inset twice', () => {
    const f = setup({ topInset: 30, traceBarHeight: 0 }); f.canvas.fitView(); const before = f.canvas.getViewport();
    f.canvas.trace('a', { direction: 'out', depth: 'all' }); f.canvas.fitView(); expect(f.canvas.getViewport()).toEqual(before);
    const auto = setup({ topInset: 30 }); auto.canvas.trace('a', { direction: 'out', depth: 'all' }); auto.canvas.fitView();
    const first = auto.canvas.getViewport(); const same = setup({ topInset: 0 }); same.canvas.trace('a', { direction: 'out', depth: 'all' }); same.canvas.fitView();
    expect(first).toEqual(same.canvas.getViewport());
  });
  it('places the reset entry below the current trace bar and changes only on explicit reset', () => {
    const f = setup(); f.canvas.trace('a', { direction: 'out', depth: 'all' }); f.root.focus();
    f.root.dispatchEvent(new KeyboardEvent('keydown', { key: '0', bubbles: true, cancelable: true }));
    const oneRow = f.canvas.getViewport(); f.resizeBar(150); expect(f.canvas.getViewport()).toEqual(oneRow);
    f.root.dispatchEvent(new KeyboardEvent('keydown', { key: '0', bubbles: true, cancelable: true }));
    expect(f.canvas.getViewport().y).toBeGreaterThan(oneRow.y);
  });
  it('uses measured clearance in selected-node fit while controlled hosts receive only a proposal', () => {
    const request = vi.fn(() => 'defer' as const); const f = setup({ controlled: true, request }); f.canvas.trace('a', { direction: 'out', depth: 'all' });
    const previous = f.canvas.getViewport(); f.canvas.fitView({ nodes: [{ id: 'a' }] });
    expect(request).toHaveBeenCalled(); expect(f.canvas.getViewport()).toEqual(previous);
  });
});

// `readableWorkflowFit`, moved from the extension's profile canvas look (`readableFit`). The extension checks it only
// in a browser runner, so these cases pin the viewport its source computes.
import { describe, expect, it, vi } from 'vitest';
import type { WorkflowCanvas, WorkflowCanvasNode } from '../canvas.js';
import type { WorkflowViewport } from '../persistence.js';
import { READABLE_WORKFLOW_ZOOM, readableWorkflowFit, readableWorkflowFitOptions } from '../readable-fit.js';

const fit = (nodes: WorkflowCanvasNode[], width: number, height: number, options?: Parameters<typeof readableWorkflowFit>[2]) => {
  const setViewport = vi.fn<(viewport: WorkflowViewport) => void>();
  const canvas = { getSnapshot: () => ({ nodes, edges: [] }), setViewport } as unknown as Pick<WorkflowCanvas, 'getSnapshot' | 'setViewport'>;
  const viewport = { clientWidth: width, clientHeight: height } as HTMLElement;
  const fitted = readableWorkflowFit(canvas, viewport, options);
  return { fitted, viewport: setViewport.mock.calls.at(-1)?.[0], calls: setViewport.mock.calls.length };
};
const card = (id: string, x: number, y: number, extra: Partial<WorkflowCanvasNode> = {}): WorkflowCanvasNode => ({ id, label: id, position: { x, y }, ...extra });

describe('readable fit', () => {
  it('centres a chart that fits at a readable zoom, never enlarging it', () => {
    expect(fit([card('a', 0, 0, { width: 240, height: 64 })], 800, 600)).toEqual({ fitted: true, viewport: { x: 280, y: 268, zoom: 1 }, calls: 1 });
  });

  it('shrinks a chart down to the readable zoom and centres it', () => {
    // 1000 × 100 at (100, 50) in an 848 × 600 box: (848 − 48) / 1000 = 0.8 across.
    const nodes = [card('a', 100, 50, { width: 500, height: 100 }), card('b', 600, 50, { width: 500, height: 100 })];
    expect(fit(nodes, 848, 600).viewport).toEqual({ x: -56, y: 220, zoom: 0.8 });
    // With a readable zoom of 0.9 the same chart no longer fits: its width at 0.9, from its top left.
    expect(fit(nodes, 848, 600, { readableZoom: 0.9 }).viewport).toEqual({ x: -66, y: -21, zoom: 0.9 });
  });

  it('shows a wide chart at the readable zoom from its top left, to be panned', () => {
    expect(fit([card('a', 0, 0), card('b', 1760, 0)], 1000, 500).viewport).toEqual({ x: 24, y: 24, zoom: READABLE_WORKFLOW_ZOOM });
  });

  it('shows a tall chart at its readable width from the top, centred across', () => {
    expect(fit([card('a', 0, 0), card('b', 0, 2936)], 800, 600).viewport).toEqual({ x: 280, y: 24, zoom: 1 });
  });

  it('keeps a top inset clear and measures only visible top-level nodes, at 240 × 64 when unsized', () => {
    const nodes = [card('a', 0, 0), card('child', 5000, 5000, { parentId: 'a' }), card('hidden', -5000, -5000, { hidden: true })];
    expect(fit(nodes, 800, 600, { topInset: 40 }).viewport).toEqual({ x: 280, y: 288, zoom: 1 });
  });

  it('does nothing without a visible top-level node or a box size', () => {
    expect(fit([], 800, 600)).toEqual({ fitted: false, viewport: undefined, calls: 0 });
    expect(fit([card('a', 0, 0, { hidden: true })], 800, 600).calls).toBe(0);
    expect(fit([card('a', 0, 0)], 0, 600).calls).toBe(0);
    expect(fit([card('a', 0, 0)], 800, 0).calls).toBe(0);
  });

  it('offers matching fitView options', () => {
    expect(readableWorkflowFitOptions).toEqual({ padding: 24, minZoom: 0.75, maxZoom: 1 });
  });
});

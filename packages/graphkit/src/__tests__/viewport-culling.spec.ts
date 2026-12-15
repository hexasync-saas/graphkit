import { describe, expect, it } from 'vitest';
import { createWorkflowCullingIndex, workflowCullingRouteBounds, type WorkflowCullingBounds, type WorkflowCullingItem } from '../viewport-culling.js';

const overlap = (a: WorkflowCullingBounds, b: WorkflowCullingBounds) => a.x <= b.x + b.width && b.x <= a.x + a.width && a.y <= b.y + b.height && b.y <= a.y + a.height;
describe('conservative viewport culling planner', () => {
  it('agrees with a full-scan oracle and preserves graph order, inclusive boundaries and unknown items', () => {
    const items: WorkflowCullingItem[] = Array.from({ length: 24 }, (_, i) => ({ id: `id-${i}`, kind: i % 2 ? 'edge' : 'node', cullSafe: i % 7 !== 0, bounds: i % 11 === 0 ? null : { x: (i % 6) * 10 - 20, y: Math.floor(i / 6) * 10 - 10, width: i % 3 ? 8 : 0, height: i % 4 ? 8 : 0 } }));
    const index = createWorkflowCullingIndex(items);
    for (const viewport of [{ x: -10, y: -10, width: 20, height: 20 }, { x: 0, y: 0, width: 10, height: 10 }, { x: 80, y: 80, width: 5, height: 5 }]) {
      const expected = items.filter(item => !item.cullSafe || !item.bounds || overlap(item.bounds, viewport)); const result = index.query(viewport);
      expect(result.nodeIds).toEqual(expected.filter(item => item.kind === 'node').map(item => item.id)); expect(result.edgeIds).toEqual(expected.filter(item => item.kind === 'edge').map(item => item.id));
    }
  });
  it('retains focused or dragged items, unknown geometry and every item when viewport is unavailable', () => {
    const items: WorkflowCullingItem[] = [{ id: 'same', kind: 'node', cullSafe: true, bounds: { x: 100, y: 100, width: 4, height: 4 } }, { id: 'same', kind: 'edge', cullSafe: true, bounds: { x: 100, y: 100, width: 4, height: 4 } }, { id: 'unknown', kind: 'node', cullSafe: true, bounds: { x: Infinity, y: 0, width: 1, height: 1 } }];
    const index = createWorkflowCullingIndex(items); expect(index.query({ x: 0, y: 0, width: 5, height: 5 }, { nodeIds: new Set(['same']) })).toEqual({ nodeIds: ['same', 'unknown'], edgeIds: [] });
    expect(index.query(null)).toEqual({ nodeIds: ['same', 'unknown'], edgeIds: ['same'] }); expect(index.query({ x: 0, y: 0, width: 0, height: 5 })).toEqual(index.query(null));
  });
  it('bounds a curve by its control hull even if both endpoints are offscreen', () => {
    const bounds = workflowCullingRouteBounds({ start: { x: -20, y: -2 }, segments: [{ type: 'C', control1: { x: 0, y: 10 }, control2: { x: 5, y: 10 }, to: { x: 20, y: -2 } }] }, 2)!;
    const index = createWorkflowCullingIndex([{ id: 'arc', kind: 'edge', cullSafe: true, bounds }]);
    expect(index.query({ x: 0, y: 0, width: 1, height: 1 }).edgeIds).toEqual(['arc']);
    expect(workflowCullingRouteBounds({ start: { x: 0, y: 0 }, segments: [{ type: 'L', to: { x: Infinity, y: 0 } }] })).toBeNull();
  });
});

it('uses fallback or discards staged export when capability or revision changes', async () => {
  const { captureWorkflowCullingExport } = await import('../viewport-culling.js'); let called = 0;
  expect(await captureWorkflowCullingExport(undefined, async () => { called++; return 'image'; })).toEqual({ status: 'fallback' }); expect(called).toBe(0);
  let revision = 1; let safe = true; const capability = { canCapture: () => safe, revision: () => revision };
  expect(await captureWorkflowCullingExport(capability, async () => { revision++; return 'stale'; })).toEqual({ status: 'stale' });
  expect(await captureWorkflowCullingExport(capability, async () => { safe = false; return 'unsafe'; })).toEqual({ status: 'fallback' });
  safe = true; expect(await captureWorkflowCullingExport(capability, async () => 'current')).toEqual({ status: 'captured', value: 'current' });
  const controller = new AbortController(); controller.abort(); await expect(captureWorkflowCullingExport(capability, async () => 'cancelled', controller.signal)).rejects.toBeDefined();
  await expect(captureWorkflowCullingExport(capability, async () => { throw new Error('capture failed'); })).rejects.toThrow('capture failed');
});

it('discards a staged scene when the host revision changes during asynchronous resource capture', async () => {
  const { captureWorkflowCullingExport } = await import('../viewport-culling.js');
  let revision = 1; let finish!: (value: string) => void;
  const resource = new Promise<string>(resolve => { finish = resolve; });
  const pending = captureWorkflowCullingExport({ canCapture: () => true, revision: () => revision }, async () => resource);
  revision++; finish('old renderer');
  expect(await pending).toEqual({ status: 'stale' });
});

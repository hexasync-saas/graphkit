import { describe, expect, it, vi } from 'vitest';
import { createAutoRelayout, findGroupFlips, hasTopologyChange } from '../workflow-auto-relayout.js';

describe('automatic relayout', () => {
  it('tracks topology rather than node order or metadata', () => {
    const before = { nodes: [{ id: 'a' }, { id: 'b', layer: 1 }], edges: [{ id: 'ab', source: 'a', target: 'b' }] };
    expect(hasTopologyChange(before, { nodes: [...before.nodes].reverse(), edges: before.edges })).toBe(false);
    expect(hasTopologyChange(before, { ...before, edges: [{ ...before.edges[0]!, layout: false }] })).toBe(true);
    expect(hasTopologyChange(before, { ...before, nodes: [{ id: 'a' }, { id: 'b', layer: 2 }] })).toBe(true);
  });
  it('recognizes a group flip with changed visible descendants', () => {
    const before = { nodes: [{ id: 'g', group: { expanded: true } }, { id: 'child', parentId: 'g' }, { id: 'other' }], edges: [] };
    const after = { nodes: [{ id: 'g', group: { expanded: false } }, { id: 'other' }], edges: [] };
    expect(findGroupFlips(before, after)).toEqual(new Set(['g']));
  });
  it('coalesces requests and aborts a superseded host without waiting', async () => {
    const signals: AbortSignal[] = [];
    const run = vi.fn((signal: AbortSignal) => { signals.push(signal); return new Promise<void>(() => {}); });
    const automatic = createAutoRelayout(run, vi.fn());
    automatic.request(); automatic.request();
    await Promise.resolve(); await Promise.resolve();
    expect(run).toHaveBeenCalledTimes(1);
    automatic.request();
    expect(signals[0]!.aborted).toBe(true);
    await Promise.resolve(); await Promise.resolve();
    expect(run).toHaveBeenCalledTimes(2);
    automatic.destroy();
    expect(signals[1]!.aborted).toBe(true);
  });
});

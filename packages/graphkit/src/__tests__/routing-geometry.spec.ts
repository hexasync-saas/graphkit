import { describe, expect, it } from 'vitest';
import { resolveWorkflowRoutingGeometry } from '../routing-geometry.js';

describe('routing geometry', () => {
  const node = { id: 'g', x: 100.25, y: 20.5, width: 310, height: 84, shape: 'diamond' as const };
  it('translates a measured card and its envelope without mutating host geometry', () => {
    const measured = { outline: { x: 2.5, y: 1.25, width: 280, height: 80 }, envelope: { x: 0, y: 0, width: 310, height: 84 } };
    expect(resolveWorkflowRoutingGeometry(node, measured)).toEqual({ id: 'g', x: 102.75, y: 21.75, w: 280, h: 80, shape: 'diamond', envelope: { x: 100.25, y: 20.5, w: 310, h: 84 } });
    expect(measured.outline.x).toBe(2.5);
  });
  it('defaults envelope to the node box and falls back to the whole node when no measurement exists', () => {
    expect(resolveWorkflowRoutingGeometry(node, { outline: { x: 0, y: 0, width: 280, height: 84 } }).envelope).toEqual({ x: 100.25, y: 20.5, w: 310, h: 84 });
    expect(resolveWorkflowRoutingGeometry(node)).toEqual({ id: 'g', x: 100.25, y: 20.5, w: 310, h: 84, shape: 'diamond' });
  });
  it('uses the rectangular frame geometry for expanded groups with visible children', () => {
    expect(resolveWorkflowRoutingGeometry({ ...node, parent: 'p', frame: true }, { outline: { x: 0, y: 0, width: 280, height: 84 } })).toEqual({ id: 'g', x: 100.25, y: 20.5, w: 310, h: 84, parent: 'p' });
  });
  it('rejects nonfinite, empty and noncontaining measurements atomically', () => {
    const invalid = [
      { outline: { x: NaN, y: 0, width: 1, height: 1 } },
      { outline: { x: 0, y: 0, width: 0, height: 2 } },
      { outline: { x: 290, y: 0, width: 40, height: 2 } },
      { outline: { x: 0, y: 0, width: 10, height: 10 }, envelope: { x: 1, y: 0, width: 20, height: 20 } },
      { outline: { x: 1, y: 1, width: 10, height: 10 }, envelope: { x: 0, y: 0, width: 20, height: 20 } },
    ];
    for (const value of invalid) expect(() => resolveWorkflowRoutingGeometry(node, value)).toThrow();
    expect(node.x).toBe(100.25);
  });
});

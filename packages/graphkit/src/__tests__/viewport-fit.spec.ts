import { describe, expect, it } from 'vitest';
import { planWorkflowViewportFit } from '../viewport-fit.js';

describe('viewport fit with overlays', () => {
  it('contains a wide and tall graph below the inset and pinned trace', () => {
    const bounds = { left: -600, top: -250, right: 800, bottom: 500 }; const pane = { width: 800, height: 500 };
    const fit = planWorkflowViewportFit(bounds, pane, { topInset: 40, traceBarHeight: 70 })!;
    expect(fit.padding.top).toBe(133);
    expect(bounds.left * fit.zoom + fit.x).toBeGreaterThanOrEqual(fit.padding.left - 1e-9);
    expect(bounds.right * fit.zoom + fit.x).toBeLessThanOrEqual(pane.width - fit.padding.right + 1e-9);
    expect(bounds.top * fit.zoom + fit.y).toBeGreaterThanOrEqual(fit.padding.top - 1e-9);
    expect(bounds.bottom * fit.zoom + fit.y).toBeLessThanOrEqual(pane.height - fit.padding.bottom + 1e-9);
  });
  it('uses the greater of padding and bar clearance and does not add an absent bar margin', () => {
    const bounds = { left: 0, top: 0, right: 100, bottom: 100 };
    const normal = planWorkflowViewportFit(bounds, { width: 1000, height: 1000 }, { topInset: 10 })!;
    expect(normal.padding.top).toBe(10 + normal.padding.bottom);
    const bar = planWorkflowViewportFit(bounds, { width: 1000, height: 1000 }, { topInset: 10, traceBarHeight: 100 })!;
    expect(bar.padding.top).toBe(133);
  });
  it('permits containment below ordinary minimum zoom and respects maximum zoom', () => {
    const wide = planWorkflowViewportFit({ left: 0, top: 0, right: 100000, bottom: 50 }, { width: 200, height: 100 })!;
    expect(wide.zoom).toBeLessThan(0.01);
    expect(planWorkflowViewportFit({ left: 0, top: 0, right: 1, bottom: 1 }, { width: 500, height: 500 }, { maxZoom: 0.7 })!.zoom).toBe(0.7);
  });
  it('handles finite huge coordinates without overflowing spans', () => {
    const max = Number.MAX_VALUE; const fit = planWorkflowViewportFit({ left: -max, top: -max, right: max, bottom: max }, { width: 1000, height: 800 })!;
    expect(fit.zoom).toBeGreaterThan(0); expect(Number.isFinite(fit.x)).toBe(true); expect(Number.isFinite(fit.y)).toBe(true);
  });
  it('returns null for a hidden pane or obstructed area and rejects invalid data', () => {
    const bounds = { left: 0, top: 0, right: 100, bottom: 100 };
    expect(planWorkflowViewportFit(bounds, { width: 0, height: 100 })).toBeNull();
    expect(planWorkflowViewportFit(bounds, { width: 100, height: 100 }, { topInset: 200 })).toBeNull();
    expect(() => planWorkflowViewportFit({ ...bounds, right: -1 }, { width: 100, height: 100 })).toThrow(TypeError);
    expect(() => planWorkflowViewportFit(bounds, { width: 100, height: 100 }, { topInset: NaN })).toThrow(TypeError);
  });
});

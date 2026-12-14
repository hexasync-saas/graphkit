import { describe, expect, it } from 'vitest';
import { planResizeAxisFrame } from '../resize-axis-planner.js';
import { createWorkflowResizeSession } from '../resize-session.js';

describe('source-style per-control resize planner', () => {
  const initial = { x: 20, y: 30, width: 100, height: 50 };
  const base = { initial, previous: initial, childOffset: { x: 0, y: 0 }, handle: 'nw' as const, axis: 'horizontal' as const, origin: [0, 0] as const, constraints: {}, constrainedChildren: [] };
  it('projects source position changes before the selected dimension', () => {
    expect(planResizeAxisFrame({ ...base, delta: { x: -10, y: -20 } })?.rect).toEqual({ x: 10, y: 10, width: 110, height: 50 });
    expect(planResizeAxisFrame({ ...base, delta: { x: -10, y: -20 }, constraints: { keepAspectRatio: true } })?.rect).toEqual({ x: -20, y: 10, width: 140, height: 50 });
  });
  it('uses source floor for fractional movement and preserves nonzero node origin', () => {
    const plan = planResizeAxisFrame({ ...base, origin: [0.5, 0.5], delta: { x: 7.5, y: 3.2 } })!;
    expect(plan.rect).toEqual({ x: 27, y: 31.5, width: 93, height: 50 });
    expect(plan.childOffset).toEqual({ x: -7, y: -3 });
  });
  it('clamps the raw aspect candidate to group children before filtering dimensions', () => {
    const plan = planResizeAxisFrame({ ...base, handle: 'n', delta: { x: 0, y: 20 }, constraints: { keepAspectRatio: true }, constrainedChildren: [{ x: 50, y: 50, width: 50, height: 20 }] })!;
    expect(plan.rect).toEqual({ x: 50, y: 45, width: 70, height: 50 });
    expect(plan.childOffset).toEqual({ x: -30, y: -15 });
  });
  it('keeps rejected frames separate from the accepted rectangle and child shift', () => {
    const first = planResizeAxisFrame({ ...base, delta: { x: -10, y: -20 } })!;
    const rejected = planResizeAxisFrame({ ...base, previous: first.rect, childOffset: first.childOffset, delta: { x: -20, y: -30 } })!;
    expect(rejected.rect.width).toBe(120);
    const next = planResizeAxisFrame({ ...base, previous: first.rect, childOffset: first.childOffset, delta: { x: -15, y: -25 } })!;
    expect(next.rect).toEqual({ x: 5, y: 5, width: 115, height: 50 });
    expect(next.childOffset).toEqual({ x: 15, y: 25 });
  });
  it('proposes the source expand-parent offset without mutating its start snapshot', () => {
    const start = { x: 5, y: 5, width: 100, height: 50 };
    const plan = planResizeAxisFrame({ ...base, initial: start, previous: start, expandParent: true, delta: { x: -10, y: -20 } })!;
    expect(plan.rect).toEqual({ x: 0, y: 0, width: 110, height: 50 });
    expect(plan.initial).toEqual({ x: 10, y: 20, width: 100, height: 50 });
    expect(start).toEqual({ x: 5, y: 5, width: 100, height: 50 });
  });
  it('matches a source child-extent and maximum-width conflict without blocking the gesture', () => {
    const rect = { x: 0, y: 0, width: 100, height: 50 };
    const plan = planResizeAxisFrame({ ...base, initial: rect, previous: rect, handle: 'e', delta: { x: -30, y: 0 }, constraints: { maxWidth: 70 }, constrainedChildren: [{ x: 0, y: 0, width: 80, height: 40 }] });
    expect(plan?.rect).toEqual({ x: 0, y: 0, width: 80, height: 50 });
  });
  it('projects an aspect-locked source candidate when child extents conflict with maxima', () => {
    const rect = { x: 0, y: 0, width: 100, height: 50 };
    const plan = planResizeAxisFrame({ ...base, initial: rect, previous: rect, handle: 'e', delta: { x: -30, y: 0 }, constraints: { keepAspectRatio: true, maxWidth: 70, maxHeight: 30 }, constrainedChildren: [{ x: 0, y: 0, width: 80, height: 40 }] });
    expect(plan?.rect).toEqual({ x: 0, y: 0, width: 80, height: 50 });
  });
  it('keeps the selected dimension and reports adjustment when the source projection exceeds the extent', () => {
    const rect = { x: 20, y: 30, width: 100, height: 50 };
    const plan = planResizeAxisFrame({ ...base, initial: rect, previous: rect, handle: 'nw', delta: { x: 0, y: 20 }, constraints: { extent: { x: 20, y: 30, width: 100, height: 50 } } });
    expect(plan?.rect).toEqual({ x: 20, y: 30, width: 100, height: 50 });
    expect(plan?.extentAdjusted).toBe(true);
  });
  it('keeps accepted axis frames and reports extent adjustment to resize listeners', () => {
    const events: unknown[] = [];
    const rect = { x: 20, y: 30, width: 100, height: 50 };
    const session = createWorkflowResizeSession({ onCommit: () => 'proposed' });
    session.subscribe(event => events.push(event));
    session.begin('n', rect, 'nw', { extent: { x: 20, y: 30, width: 100, height: 50 } }, undefined, { axis: 'horizontal', origin: [0, 0], constrainedChildren: [] });
    session.move({ x: 0, y: 20 });
    expect(session.getState()).toMatchObject({ rect, axisPlan: { extentAdjusted: true } });
    expect(events).toContainEqual(expect.objectContaining({ type: 'resize', state: expect.objectContaining({ axisPlan: expect.objectContaining({ extentAdjusted: true }) }) }));
  });
  it('rejects invalid host limits before beginning an axis session', () => {
    const session = createWorkflowResizeSession({ onCommit: () => 'committed' });
    expect(() => session.begin('n', initial, 'se', { minWidth: 130, maxWidth: 80 }, undefined, { axis: 'horizontal', origin: [0, 0], constrainedChildren: [] })).toThrow(/constraints/i);
    expect(session.getState()).toBeNull();
  });
  it('preserves child right and bottom extrema when their enclosing width rounds', () => {
    const rect = { x: -9007199254740992, y: 0, width: 9007199254740994, height: 10 };
    const children = [{ x: -9007199254740992, y: 0, width: 0, height: 0 }, { x: 0, y: 0, width: 1, height: 0 }];
    const session = createWorkflowResizeSession({ onCommit: () => 'committed' });
    session.begin('n', rect, 'e', {}, undefined, { axis: 'horizontal', origin: [0, 0], constrainedChildren: children });
    expect(() => session.move({ x: -2, y: 0 })).toThrow(/contain/i);
  });
  it.each([NaN, Infinity, -Infinity])('rejects a nonfinite delta %s before invoking the validator', x => {
    let calls = 0;
    const session = createWorkflowResizeSession({ shouldResize: () => { calls++; }, onCommit: () => 'committed' });
    session.begin('n', initial, 'se', {}, undefined, { axis: 'horizontal', origin: [0, 0], constrainedChildren: [] });
    expect(() => session.move({ x, y: 0 })).toThrow(/geometry/i);
    expect(calls).toBe(0); expect(session.getState()).toBeNull();
  });
  it('rejects overflow from a finite origin before invoking the validator', () => {
    let calls = 0;
    const session = createWorkflowResizeSession({ shouldResize: () => { calls++; }, onCommit: () => 'committed' });
    session.begin('n', { x: 0, y: 0, width: 1e308, height: 50 }, 'w', {}, undefined, { axis: 'horizontal', origin: [1e308, 0], constrainedChildren: [] });
    expect(() => session.move({ x: -1e307, y: 0 })).toThrow(/finite/i);
    expect(calls).toBe(0); expect(session.getState()).toBeNull();
  });
});

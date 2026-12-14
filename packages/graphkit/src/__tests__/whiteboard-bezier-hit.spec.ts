import { describe, expect, it } from 'vitest';
import { whiteboardEraserHitsRoute as hits } from '../whiteboard-bezier-hit.js';
import type { RouteGeometry } from '../routing/geometry.js';
const p = (x: number, y: number) => ({x,y});
const quadratic = (height: number): RouteGeometry => ({ start:p(0,height), segments:[{type:'Q', control:p(1,-height), to:p(2,height)}] });

describe('eraser vs authoritative Bézier centerline', () => {
  it('detects crossing, exact tangency, one ULP miss and endpoint disks', () => {
    const q = quadratic(1);
    expect(hits(p(0,0),p(2,0),q,0)).toBe(true);
    expect(hits(p(1,0),p(1,0),q,0)).toBe(true);
    expect(hits(p(1,-1),p(1,-1),q,0.5)).toBe(false);
    const q2: RouteGeometry = {start:p(0,2),segments:[{type:'Q',control:p(1,0),to:p(2,2)}]};
    expect(hits(p(0,0),p(2,0),q2,1)).toBe(true);
    expect(hits(p(0,0),p(2,0),q2,1-Number.EPSILON/2)).toBe(false);
    expect(hits(p(-1,0),p(0,0),q,1)).toBe(true);
  });
  it('handles a shared algebraic boundary and cubic or degenerate curves', () => {
    expect(hits(p(1,0),p(2,-1),quadratic(1),0)).toBe(true);
    const cubic: RouteGeometry = {start:p(0,0),segments:[{type:'C',control1:p(1,2),control2:p(2,-2),to:p(3,0)}]};
    expect(hits(p(1.5,-1),p(1.5,1),cubic,0)).toBe(true);
    expect(hits(p(4,0),p(4,1),cubic,0)).toBe(false);
    const dot: RouteGeometry = {start:p(1,1),segments:[{type:'C',control1:p(1,1),control2:p(1,1),to:p(1,1)}]};
    expect(hits(p(0,0),p(0,0),dot,1.4)).toBe(false);
    expect(hits(p(0,0),p(0,0),dot,1.5)).toBe(true);
  });
  it('detects a repeated irrational contact without floating-point root rounding', () => {
    const curve: RouteGeometry = {start:p(0,-0.5),segments:[{type:'Q',control:p(0.5,-0.5),to:p(1,0.5)}]};
    expect(hits(p(0,0),p(1,0),curve,0)).toBe(true);
    expect(hits(p(0,0.5),p(0.5,0.5),curve,0)).toBe(false);
    // Projection and cross constraints share the irrational root sqrt(1/2).
    const shared: RouteGeometry = {start:p(0,-0.5),segments:[{type:'Q',control:p(0,-0.5),to:p(1,0.5)}]};
    expect(hits(p(0.5,0),p(1,0),shared,0)).toBe(true);
    expect(hits(p(0.5000000000000001,0),p(1,0),shared,0)).toBe(false);
  });
  it('handles extreme and subnormal finite coordinates and does not skip later segments', () => {
    const huge: RouteGeometry = {start:p(0,1),segments:[{type:'Q',control:p(1e150,-1),to:p(2e150,1)}]};
    expect(hits(p(1e150,0),p(1e150,0),huge,0)).toBe(true);
    expect(hits(p(1,0),p(1,0),quadratic(Number.MIN_VALUE),0)).toBe(true);
    const lines: RouteGeometry = {start:p(0,0),segments:[{type:'L',to:p(1,0)},{type:'L',to:p(2,0)}]};
    expect(hits(p(2,0),p(2,0),lines,0)).toBe(true);
  });
  it('rejects invalid coordinates and negative radius', () => {
    expect(() => hits(p(0,0),p(0,0),quadratic(1),-1)).toThrow(TypeError);
    expect(() => hits(p(NaN,0),p(0,0),quadratic(1),1)).toThrow(TypeError);
    const laterInvalid: RouteGeometry = {start:p(0,0),segments:[{type:'L',to:p(1,0)},{type:'L',to:p(NaN,0)}]};
    expect(() => hits(p(0,0),p(0,0),laterInvalid,0)).toThrow(TypeError);
    expect(() => hits(p(0,0),p(0,0),quadratic(1),0,-1)).toThrow(TypeError);
  });
  it('adds separate eraser and stroke radii exactly, including overflow',()=>{
    const line: RouteGeometry={start:p(-10,0),segments:[{type:'L',to:p(10,0)}]};
    expect(hits(p(0,1.5),p(0,1.5),line,1,0.5)).toBe(true);
    expect(hits(p(0,1.5000000000000002),p(0,1.5000000000000002),line,1,0.5)).toBe(false);
    expect(hits(p(Number.MAX_VALUE,0),p(Number.MAX_VALUE,0),line,Number.MAX_VALUE,Number.MAX_VALUE)).toBe(true);
  });
});

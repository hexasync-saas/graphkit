import { expect, it } from 'vitest';
import { buildWorkflowEdgeGeometry, type WorkflowBuiltinEdgeType, type WorkflowEdgeEndpoints, type WorkflowBuiltinEdgeGeometry } from '../edge-presentation.js';

type VueOptions = { compatibility: 'vue-flow'; curvature?: number; offset?: number; borderRadius?: number; stepPosition?: number };
const build = buildWorkflowEdgeGeometry as unknown as (type: WorkflowBuiltinEdgeType, ends: WorkflowEdgeEndpoints, options: VueOptions) => WorkflowBuiltinEdgeGeometry;

it('uses source axis-based bezier control distances and parametric midpoint', () => {
  const edge = build('bezier', { source: { x: 0, y: 0 }, target: { x: 100, y: 200 }, sourceSide: 'right', targetSide: 'top' }, { compatibility: 'vue-flow' });
  expect(edge.geometry.segments[0]).toEqual({ type: 'C', control1: { x: 50, y: 0 }, control2: { x: 100, y: 100 }, to: { x: 100, y: 200 } });
  expect(edge.label.x).toBeCloseTo(68.75); expect(edge.label.y).toBeCloseTo(62.5);
});

it('applies source curvature when the target is behind its handle', () => {
  const edge = build('bezier', { source: { x: 200, y: 0 }, target: { x: 0, y: 100 }, sourceSide: 'right', targetSide: 'left' }, { compatibility: 'vue-flow', curvature: .5 });
  const cubic = edge.geometry.segments[0]; if (cubic?.type !== 'C') throw new Error('Expected cubic.');
  expect(cubic.control1.x).toBeCloseTo(376.7766952966369); expect(cubic.control2.x).toBeCloseTo(-176.7766952966369);
});

it('uses source step offset, radius, step position and label anchor', () => {
  const edge = build('smoothstep', { source: { x: 0, y: 0 }, target: { x: 200, y: 100 }, sourceSide: 'right', targetSide: 'left' }, { compatibility: 'vue-flow', offset: 30, borderRadius: 10, stepPosition: .25 });
  expect(edge.geometry.segments.some(segment => segment.type === 'Q' && segment.control.x === 65 && segment.control.y === 0 && segment.to.x === 65 && segment.to.y === 10)).toBe(true);
  expect(edge.label).toEqual({ x: 65, y: 50 });
});

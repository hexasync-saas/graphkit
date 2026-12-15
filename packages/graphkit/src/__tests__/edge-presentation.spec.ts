import { describe, expect, it } from 'vitest';
import { buildWorkflowEdgeGeometry, createWorkflowBuiltinRouteResolver, normalizeWorkflowEdgeSemantics, resolveWorkflowEdgePresentation, workflowFailureMarkPosition } from '../edge-presentation.js';
import { routeEdges } from '../routing/index.js';

it('normalizes legacy semantics while explicit values take precedence', () => {
  const data = { label: 'old', variant: 'failure', tone: 'legacy', certainty: 'possible', context: true, execution: 'unfinished' };
  expect(normalizeWorkflowEdgeSemantics({ source: 'a', target: 'b', data })).toMatchObject({ label: 'old', failure: true, tone: 'legacy', possible: true, context: true, execution: 'unfinished' });
  expect(normalizeWorkflowEdgeSemantics({ source: 'a', target: 'b', label: '', variant: 'default', tone: 'new', possible: false, context: false, execution: 'failed', data })).toMatchObject({ label: '', tone: 'new', possible: false, context: false, execution: 'failed' });
  expect(normalizeWorkflowEdgeSemantics({ source: 'a', target: 'b', variant: 'default', data }).failure).toBeUndefined();
  expect(normalizeWorkflowEdgeSemantics({ source: 'a', target: 'b', certainty: 'certain', data }).possible).toBe(false);
});

it('ignores non-string execution values without coercing host objects', () => {
  const execution = { toString() { throw new Error('execution must not be coerced'); } };
  expect(normalizeWorkflowEdgeSemantics({ source: 'a', target: 'b', execution }).execution).toBeUndefined();
  expect(normalizeWorkflowEdgeSemantics({ source: 'a', target: 'b', data: { execution } }).execution).toBeUndefined();
  for (const value of ['reached', 'unfinished', 'failed', 'notTaken'] as const) expect(normalizeWorkflowEdgeSemantics({ source: 'a', target: 'b', execution: value }).execution).toBe(value);
});

describe('built-in edge geometry', () => {
  const ends = { source: { x: 10, y: 20 }, target: { x: 210, y: 120 }, sourceSide: 'right' as const, targetSide: 'left' as const };
  it('provides distinct geometry with the same endpoints and a finite label for every type', () => {
    const types = ['straight', 'bezier', 'simplebezier', 'step', 'smoothstep'] as const;
    const paths = types.map(type => {
      const result = buildWorkflowEdgeGeometry(type, ends);
      expect(result.geometry.start).toEqual(ends.source);
      expect(result.geometry.segments.at(-1)?.to).toEqual(ends.target);
      expect(Number.isFinite(result.label.x) && Number.isFinite(result.label.y)).toBe(true);
      return result.path;
    });
    expect(new Set(paths).size).toBe(types.length);
    expect(buildWorkflowEdgeGeometry('step', ends).geometry.segments.every(segment => segment.type === 'L')).toBe(true);
    expect(buildWorkflowEdgeGeometry('smoothstep', ends).geometry.segments.some(segment => segment.type === 'Q')).toBe(true);
  });
  it('keeps step segments orthogonal for mixed and same-side ports', () => {
    for (const sourceSide of ['top', 'right', 'bottom', 'left'] as const) for (const targetSide of ['top', 'right', 'bottom', 'left'] as const) {
      const route = buildWorkflowEdgeGeometry('step', { ...ends, sourceSide, targetSide }).geometry;
      let previous = route.start;
      for (const segment of route.segments) { expect(segment.type).toBe('L'); expect(previous.x === segment.to.x || previous.y === segment.to.y).toBe(true); previous = segment.to; }
    }
  });
  it('rejects non-finite endpoints', () => expect(() => buildWorkflowEdgeGeometry('straight', { ...ends, source: { x: NaN, y: 0 } })).toThrow());
  it('preserves floating shape anchors and self-loop geometry while checking changed paths for obstacles', () => {
    const boxes = [{ id: 'a', x: 0, y: 0, w: 100, h: 80, shape: 'diamond' as const }, { id: 'b', x: 300, y: 0, w: 100, h: 80 }, { id: 'wall', x: 180, y: 0, w: 20, h: 80 }];
    const routes = routeEdges(boxes, [{ id: 'ab', source: 'a', target: 'b' }, { id: 'loop', source: 'a', target: 'a' }]);
    const base = routes.get('ab')!; const loop = routes.get('loop')!;
    const resolve = createWorkflowBuiltinRouteResolver(boxes);
    expect(resolve('floating', base, 'a', 'b')).toBe(base);
    expect(resolve('straight', loop, 'a', 'a')).toBe(loop);
    const straight = resolve('straight', base, 'a', 'b');
    expect(straight.source).toEqual(base.source); expect(straight.target).toEqual(base.target);
    expect(straight.geometry.start).toEqual(base.source); expect(straight.geometry.segments.at(-1)?.to).toEqual(base.target);
    expect(straight.clear).toBe(false);
    expect(() => resolve('step', base, 'a', 'missing')).toThrow(/endpoint rectangles/);
  });
});

describe('workflow edge semantics', () => {
  const base = { source: 'A', target: 'B' };
  it('keeps possible, context and failure cues when execution and tone take precedence', () => {
    const result = resolveWorkflowEdgePresentation({ ...base, tone: 'orders', possible: true, context: true, failure: true, execution: 'unfinished', selected: true }, { tones: { orders: { stroke: 'purple', dash: '2 2' } }, executionColors: { unfinished: 'orange' } });
    expect(result).toMatchObject({ stroke: 'orange', dash: '4 3', width: 3.75, startMarker: 'diamond', endMarker: 'open', failureMark: true, animate: false });
    expect(result).toMatchObject({ markerStroke: 'orange', markerFill: 'none' });
    expect(result.accessibleName).toContain('unfinished');
  });
  it('uses failure dash when untoned, and keeps failure visible with a family dash', () => {
    expect(resolveWorkflowEdgePresentation({ ...base, failure: true })).toMatchObject({ dash: '5 4', failureMark: false });
    expect(resolveWorkflowEdgePresentation({ ...base, failure: true, tone: 't' }, { tones: { t: { stroke: 'blue', dash: '1 3' } } })).toMatchObject({ dash: '1 3', failureMark: true });
  });
  it('rejects unsafe or unmapped tone values and respects reduced motion and localized names', () => {
    const presentation = resolveWorkflowEdgePresentation({ ...base, tone: 'x) ; color:red', active: true, execution: 'notTaken' }, { reducedMotion: true, name: parts => `${parts.source} to ${parts.target}: ${parts.execution}` });
    expect(presentation.stroke).toBe('var(--graphkit-edge-execution-notTaken, var(--bh-diagram-nottaken-stroke))');
    expect(presentation.dash).toBe('6 3');
    expect(presentation.animate).toBe(false);
    expect(presentation.accessibleName).toBe('A to B: notTaken');
    expect(resolveWorkflowEdgePresentation({ ...base, tone: 'unsafe\n' }, { tones: { 'unsafe\n': { stroke: 'red' } } }).stroke).toBe('var(--graphkit-contrast-edge, var(--graphkit-edge, var(--graphkit-accent, var(--bh-color-border-info))))');
  });
  it('keeps hover dashes static even when reduced motion is not requested', () => {
    expect(resolveWorkflowEdgePresentation({ ...base, active: true })).toMatchObject({ dash: '6 4', animate: false });
  });
  it('uses the resolved interaction or execution ink for closed arrowheads', () => {
    const selected = resolveWorkflowEdgePresentation({ ...base, selected: true });
    expect(selected.markerStroke).toBe(selected.stroke); expect(selected.markerFill).toBe(selected.stroke);
    const failed = resolveWorkflowEdgePresentation({ ...base, execution: 'failed' });
    expect(failed.markerStroke).toBe(failed.stroke); expect(failed.markerFill).toBe(failed.stroke);
  });
});

describe('failure marker placement', () => {
  it('places the marker beside a measured label, or at the route label point when no label exists', () => {
    const point = { x: 120, y: 45 };
    expect(workflowFailureMarkPosition(point, null, { size: 16, gap: 4 })).toEqual(point);
    expect(workflowFailureMarkPosition(point, { x: 80, y: 35, width: 80, height: 20 }, { size: 16, gap: 4 })).toEqual({ x: 68, y: 45 });
    expect(workflowFailureMarkPosition(point, { x: -15, y: 35, width: 270, height: 20 }, { size: 10, gap: 7 })).toEqual({ x: -27, y: 45 });
    expect(point).toEqual({ x: 120, y: 45 });
  });
  it('rejects invalid measurements', () => {
    expect(() => workflowFailureMarkPosition({ x: 0, y: 0 }, null, { size: 0, gap: 2 })).toThrow(TypeError);
    expect(() => workflowFailureMarkPosition({ x: 0, y: 0 }, { x: 1, y: 2, width: -1, height: 2 }, { size: 4, gap: 2 })).toThrow(TypeError);
    expect(() => workflowFailureMarkPosition({ x: Infinity, y: 0 }, null, { size: 4, gap: 2 })).toThrow(TypeError);
  });
});

describe('Beehexa generic edge tones', () => {
  it.each([['blue','blue','none'],['red','red','2 4'],['green','green','9 3 2 3']])('keeps %s family cues through interaction, failure and markers', (tone, hue, dash) => {
    const edge = {source:'A',target:'B',tone,possible:true,context:true,failure:true};
    for (const state of [{},{active:true},{selected:true},{traced:true}]) {
      const result = resolveWorkflowEdgePresentation({...edge,...state});
      expect(result).toMatchObject({stroke:`var(--graphkit-edge-tone-${tone}, var(--bh-color-${hue}-9))`,dash,opacity:state.active || state.selected || state.traced ? 1 : .55,startMarker:'diamond',endMarker:'open',failureMark:true,markerStroke:`var(--graphkit-edge-tone-${tone}, var(--bh-color-${hue}-9))`});
    }
    expect(resolveWorkflowEdgePresentation({...edge,dimmed:true}).opacity).toBe(.18);
    expect(resolveWorkflowEdgePresentation({...edge,execution:'unfinished'}).dash).toBe('4 3');
  });
  it('keeps host overrides and resolves safe custom tone aliases', () => {
    expect(resolveWorkflowEdgePresentation({source:'A',target:'B',tone:'red'},{tones:{red:{stroke:'purple',dash:'1 3'}}})).toMatchObject({stroke:'purple',dash:'1 3'});
    expect(resolveWorkflowEdgePresentation({source:'A',target:'B',tone:'unknown'})).toMatchObject({stroke:'var(--graphkit-edge-tone-unknown, var(--graphkit-contrast-edge, var(--graphkit-edge, var(--graphkit-accent, var(--bh-color-border-info)))))',dash:'none',cssDash:'var(--graphkit-edge-tone-unknown-dash, none)'});
  });
});

it('exposes straight and cubic edge centers and source-relative offsets to custom renderers', async () => {
  const { getEdgeCenter, getBezierEdgeCenter } = await import('../edge-presentation.js');
  expect(getEdgeCenter({ sourceX: 10, sourceY: 40, targetX: -10, targetY: 20 })).toEqual([0, 30, 10, 10]);
  expect(getEdgeCenter({ sourceX: 5, sourceY: 7, targetX: 5, targetY: 7 })).toEqual([5, 7, 0, 0]);
  expect(getEdgeCenter({ sourceX: Number.MIN_VALUE, sourceY: 0, targetX: Number.MIN_VALUE, targetY: 0 })).toEqual([Number.MIN_VALUE, 0, 0, 0]);
  expect(getEdgeCenter({ sourceX: -1e308, sourceY: 0, targetX: 1e308, targetY: 0 })).toEqual([0, 0, 1e308, 0]);
  expect(getBezierEdgeCenter({ sourceX: 0, sourceY: 0, sourceControlX: 0, sourceControlY: 80, targetControlX: 40, targetControlY: 80, targetX: 40, targetY: 0 })).toEqual([20, 60, 20, 60]);
});

it.each([Number.MIN_VALUE, 1e308, -1e308])('preserves a constant cubic curve at %s', async value => {
  const { getBezierEdgeCenter } = await import('../edge-presentation.js');
  expect(getBezierEdgeCenter({ sourceX: value, sourceY: value, sourceControlX: value, sourceControlY: value, targetControlX: value, targetControlY: value, targetX: value, targetY: value })).toEqual([value, value, 0, 0]);
});


it('matches the source cubic midpoint for ordinary asymmetric control points', async () => {
  const { getBezierEdgeCenter } = await import('../edge-presentation.js');
  const input = { sourceX: -14, sourceY: 5, sourceControlX: 22, sourceControlY: 43, targetControlX: 60, targetControlY: -9, targetX: 108, targetY: 20 };
  const x = input.sourceX * .125 + input.sourceControlX * .375 + input.targetControlX * .375 + input.targetX * .125;
  const y = input.sourceY * .125 + input.sourceControlY * .375 + input.targetControlY * .375 + input.targetY * .125;
  expect(getBezierEdgeCenter(input)).toEqual([x, y, Math.abs(x - input.sourceX), Math.abs(y - input.sourceY)]);
});

it('provides straight and Bézier path tuples for host custom edges', async () => {
  const { getStraightPath, getBezierPath, getSimpleBezierPath } = await import('../edge-presentation.js');
  const input = { sourceX: 0, sourceY: 0, targetX: 100, targetY: 80 };
  const straight = getStraightPath(input); expect(straight.slice(1)).toEqual([50, 40, 50, 40]); expect(straight[0]).toMatch(/^M/);
  for (const fn of [getBezierPath, getSimpleBezierPath]) { const result = fn(input); expect(result[0]).toContain('C'); expect(result.slice(1)).toEqual([50, 40, 50, 40]); }
  const custom = getBezierPath({ sourceX: 100, sourceY: 80, targetX: 0, targetY: 0, sourcePosition: 'right', targetPosition: 'left', curvature: .7 }); expect(custom).toEqual(['M100,80 C275,80 -175,0 0,0', 50, 40, 50, 40]);
});

it('exposes smooth-step paths with source-compatible centers, padding and offsets', async () => {
  const { getSmoothStepPath } = await import('../edge-presentation.js');
  const input = { sourceX: 0, sourceY: 0, targetX: 100, targetY: 80 };
  expect(getSmoothStepPath(input).slice(1)).toEqual([50, 40, 50, 40]);
  const custom = getSmoothStepPath({ ...input, sourcePosition: 'right', targetPosition: 'left', centerX: 35, centerY: 17, borderRadius: 4, offset: 12 });
  expect(custom.slice(1)).toEqual([35, 17, 50, 40]); expect(custom[0]).toContain('Q');
  expect(getSmoothStepPath({ ...input, sourcePosition: 'right', targetPosition: 'left', centerX: 0, offset: 12 }).slice(1)).toEqual([0, 40, 50, 40]);
  expect(() => getSmoothStepPath({ ...input, centerY: NaN })).toThrow(/geometry options/i);
  const mixed = getSmoothStepPath({ ...input, sourcePosition: 'right', targetPosition: 'bottom', centerX: 35, centerY: 17 });
  const noOverrides = getSmoothStepPath({ ...input, sourcePosition: 'right', targetPosition: 'bottom' });
  expect(mixed).toEqual(noOverrides);
});

it('keeps straight edge label midpoints finite for large and opposite-sign endpoints', () => {
  for (const [sourceX, targetX, midpoint] of [[0, 1e200, 5e199], [0, -1e200, -5e199], [-1e308, 1e308, 0]] as const) {
    const edge = buildWorkflowEdgeGeometry('straight', { source: { x: sourceX, y: 0 }, target: { x: targetX, y: 0 }, sourceSide: 'right', targetSide: 'left' });
    expect(Number.isFinite(edge.label.x)).toBe(true);
    expect(edge.label.x / 1e200).toBeCloseTo(midpoint / 1e200, 12);
    expect(edge.label.y).toBe(0);
  }
});


it.each([['reached', '--bh-color-text'], ['unfinished', '--bh-diagram-log-unfinished'], ['failed', '--bh-diagram-fail-stroke'], ['notTaken', '--bh-diagram-nottaken-stroke']] as const)('execution %s takes precedence over tone and selection', (execution, token) => {
  const edge = { source: 'a', target: 'b', tone: 'red', execution, selected: true, possible: true, context: true };
  const result = resolveWorkflowEdgePresentation(edge);
  expect(result.stroke).toBe(`var(--graphkit-edge-execution-${execution}, var(${token}))`);
  if (execution !== 'notTaken') { expect(result.width).toBe(3.75); expect(result.cssWidth).toBe('calc(var(--graphkit-edge-execution-width, var(--bh-border-width-focused, 2px)) + 1.5px)'); expect(resolveWorkflowEdgePresentation({ ...edge, selected: false }).cssWidth).toBe('var(--graphkit-edge-execution-width, var(--bh-border-width-focused, 2px))'); } else expect(result.cssWidth).toBeUndefined();
  expect(result.markerStroke).toBe(result.stroke);
  expect(result.startMarker).toBe('diamond'); expect(result.endMarker).toBe('open');
  expect(result.accessibleName).toContain(execution);
  expect(resolveWorkflowEdgePresentation(edge, { executionColors: { [execution]: 'purple' } }).stroke).toBe('purple');
});


it('uses the themed context width only at rest and below walked execution precedence', () => {
  const edge = { source: 'a', target: 'b', context: true };
  const expected = 'var(--graphkit-edge-context-width, var(--bh-border-width-default, 1px))';
  expect(resolveWorkflowEdgePresentation(edge)).toMatchObject({ width: 1, cssWidth: expected });
  expect(resolveWorkflowEdgePresentation({ ...edge, execution: 'notTaken' }).cssWidth).toBe(expected);
  for (const state of [{ selected: true }, { active: true }, { traced: true }]) expect(resolveWorkflowEdgePresentation({ ...edge, ...state }).cssWidth).toBeUndefined();
  expect(resolveWorkflowEdgePresentation({ ...edge, execution: 'reached' }).cssWidth).toBe('var(--graphkit-edge-execution-width, var(--bh-border-width-focused, 2px))');
});

it.each([['blue', 'none'], ['red', '2 4'], ['green', '9 3 2 3']] as const)('exposes theme aliases without changing legacy %s tone dash', (tone, dash) => {
  const edge = { source: 'a', target: 'b', tone };
  const result = resolveWorkflowEdgePresentation(edge);
  expect(result.dash).toBe(dash); expect(result.cssDash).toBe(`var(--graphkit-edge-tone-${tone}-dash, ${dash})`);
  expect(resolveWorkflowEdgePresentation({ ...edge, execution: 'unfinished' }).cssDash).toBe('var(--graphkit-edge-execution-unfinished-dash, 4 3)');
  const custom = resolveWorkflowEdgePresentation(edge, { tones: { [tone]: { stroke: 'purple', dash: '3 8' } } });
  expect(custom).toMatchObject({ stroke: 'purple', dash: '3 8' }); expect(custom.cssDash).toBeUndefined();
});


it('retains safe custom tone and failure cues without requiring a registered palette', () => {
  const edge = { source: 'a', target: 'b', tone: 'violet_2', failure: true, possible: true, context: true };
  const result = resolveWorkflowEdgePresentation(edge);
  expect(result.stroke).toBe('var(--graphkit-edge-tone-violet_2, var(--graphkit-edge-failure, var(--bh-diagram-fail-stroke)))');
  expect(result.cssDash).toBe('var(--graphkit-edge-tone-violet_2-dash, none)');
  expect(result.cssAnimatedDash).toBe('var(--graphkit-edge-tone-violet_2-dash, 5)');
  expect(result.failureMark).toBe(true); expect(result.startMarker).toBe('diamond'); expect(result.endMarker).toBe('open');
  const unsafe = resolveWorkflowEdgePresentation({ ...edge, tone: 'violet);color:red' });
  expect(unsafe.stroke).toBe('var(--graphkit-edge-failure, var(--bh-diagram-fail-stroke))'); expect(unsafe.cssDash).toBeUndefined(); expect(unsafe.failureMark).toBe(false);
  expect(resolveWorkflowEdgePresentation(edge, { tones: { violet_2: { stroke: 'purple', dash: '2 8' } } })).toMatchObject({ stroke: 'purple', dash: '2 8' });
});

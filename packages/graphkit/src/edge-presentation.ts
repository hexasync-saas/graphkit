import { workflowDefaultEdgeInk } from './default-look.js';
import { geometryEntersObstacles, obstaclesFor, pathOf, sampleGeometry, type Obstacle, type PathSegment, type RouteGeometry } from './routing/geometry.js';
import { obstacleSets, type Route } from './routing/route-edges.js';
import type { Point, Rect, Side } from './routing/types.js';
import { buildVueWorkflowEdgeGeometry } from './edge-geometry-vue.js';

/** Midpoint without overflowing finite opposite-sign endpoints or underflowing equal values. */
function finiteMidpoint(a: number, b: number): number {
  const distance = b - a;
  return Number.isFinite(distance) ? a + distance / 2 : a / 2 + b / 2;
}

/** Return midpoint and absolute source-relative offsets for a straight edge. */
export function getEdgeCenter({ sourceX, sourceY, targetX, targetY }: { sourceX: number; sourceY: number; targetX: number; targetY: number }): [number, number, number, number] {
  const halfDistance = (a: number, b: number) => { const distance = b - a; return Number.isFinite(distance) ? Math.abs(distance) / 2 : Math.abs(b / 2 - a / 2); };
  return [finiteMidpoint(sourceX, targetX), finiteMidpoint(sourceY, targetY), halfDistance(sourceX, targetX), halfDistance(sourceY, targetY)];
}

/** Return the cubic Bézier point at t=0.5 and its absolute source-relative offsets. */
export function getBezierEdgeCenter({ sourceX, sourceY, sourceControlX, sourceControlY, targetControlX, targetControlY, targetX, targetY }: { sourceX: number; sourceY: number; sourceControlX: number; sourceControlY: number; targetControlX: number; targetControlY: number; targetX: number; targetY: number }): [number, number, number, number] {
  const center = (a: number, b: number, c: number, d: number) => {
    const first = finiteMidpoint(a, b); const middle = finiteMidpoint(b, c); const last = finiteMidpoint(c, d);
    return finiteMidpoint(finiteMidpoint(first, middle), finiteMidpoint(middle, last));
  };
  const x = center(sourceX, sourceControlX, targetControlX, targetX);
  const y = center(sourceY, sourceControlY, targetControlY, targetY);
  return [x, y, Math.abs(x - sourceX), Math.abs(y - sourceY)];
}

export interface WorkflowEdgePathParams { sourceX: number; sourceY: number; targetX: number; targetY: number }
export interface WorkflowBezierPathParams extends WorkflowEdgePathParams { sourcePosition?: Side; targetPosition?: Side; curvature?: number }
export type WorkflowEdgePath = [path: string, labelX: number, labelY: number, offsetX: number, offsetY: number];

/** Straight path and label coordinates for host-owned SVG edges. */
export function getStraightPath(input: WorkflowEdgePathParams): WorkflowEdgePath {
  const { sourceX, sourceY, targetX, targetY } = input;
  if (![sourceX, sourceY, targetX, targetY].every(Number.isFinite)) throw new TypeError('Invalid edge endpoints.');
  return [`M ${sourceX},${sourceY}L ${targetX},${targetY}`, ...getEdgeCenter(input)];
}

function cubicPath(input: WorkflowBezierPathParams, simple: boolean): WorkflowEdgePath {
  const { sourceX, sourceY, targetX, targetY, sourcePosition = 'bottom', targetPosition = 'top', curvature } = input;
  const result = buildWorkflowEdgeGeometry(simple ? 'simplebezier' : 'bezier', { source: { x: sourceX, y: sourceY }, target: { x: targetX, y: targetY }, sourceSide: sourcePosition, targetSide: targetPosition }, { compatibility: 'vue-flow', ...(simple || curvature === undefined ? {} : { curvature }) });
  const segment = result.geometry.segments[0];
  if (!segment || segment.type !== 'C') throw new Error('Cubic edge geometry did not produce a Bézier segment.');
  const { control1, control2 } = segment;
  const center = getBezierEdgeCenter({ sourceX, sourceY, targetX, targetY, sourceControlX: control1.x, sourceControlY: control1.y, targetControlX: control2.x, targetControlY: control2.y });
  return [`M${sourceX},${sourceY} C${control1.x},${control1.y} ${control2.x},${control2.y} ${targetX},${targetY}`, ...center];
}

/** Bézier path with optional endpoint sides and curvature. */
export function getBezierPath(input: WorkflowBezierPathParams): WorkflowEdgePath { return cubicPath(input, false); }
/** Bézier path whose controls lie halfway between endpoint axes. */
export function getSimpleBezierPath(input: Omit<WorkflowBezierPathParams, 'curvature'>): WorkflowEdgePath { return cubicPath(input, true); }

export interface WorkflowSmoothStepPathParams extends WorkflowEdgePathParams {
  sourcePosition?: Side; targetPosition?: Side; borderRadius?: number; centerX?: number; centerY?: number; offset?: number; stepPosition?: number;
}

/** Orthogonal rounded path, label coordinates and endpoint-center offsets. */
export function getSmoothStepPath(input: WorkflowSmoothStepPathParams): WorkflowEdgePath {
  const { sourceX, sourceY, targetX, targetY, sourcePosition = 'bottom', targetPosition = 'top', borderRadius, centerX, centerY, offset, stepPosition } = input;
  const result = buildWorkflowEdgeGeometry('smoothstep', { source: { x: sourceX, y: sourceY }, target: { x: targetX, y: targetY }, sourceSide: sourcePosition, targetSide: targetPosition }, { compatibility: 'vue-flow', borderRadius, centerX, centerY, offset, stepPosition });
  const [, , offsetX, offsetY] = getEdgeCenter(input);
  return [result.path, result.label.x, result.label.y, offsetX, offsetY];
}

export type WorkflowBuiltinEdgeType = 'straight' | 'bezier' | 'simplebezier' | 'step' | 'smoothstep';
export interface WorkflowEdgeEndpoints { source: Point; target: Point; sourceSide: Side; targetSide: Side }
export interface WorkflowBuiltinEdgeGeometry { geometry: RouteGeometry; path: string; label: Point }
export interface WorkflowVueEdgeGeometryOptions { compatibility: 'vue-flow'; curvature?: number; offset?: number; borderRadius?: number; stepPosition?: number; centerX?: number; centerY?: number }

const normal: Record<Side, Point> = { top: { x: 0, y: -1 }, right: { x: 1, y: 0 }, bottom: { x: 0, y: 1 }, left: { x: -1, y: 0 } };
const horizontal = (side: Side) => side === 'left' || side === 'right';
const move = (p: Point, side: Side, amount: number): Point => ({ x: p.x + normal[side].x * amount, y: p.y + normal[side].y * amount });

/** Geometric half-length, approximated for curves, for labels and controls. */
function labelPosition(geometry: RouteGeometry): Point {
  const only = geometry.segments.length === 1 ? geometry.segments[0] : undefined;
  if (only?.type === 'L' && !Number.isFinite(Math.hypot(only.to.x - geometry.start.x, only.to.y - geometry.start.y))) {
    return { x: finiteMidpoint(geometry.start.x, only.to.x), y: finiteMidpoint(geometry.start.y, only.to.y) };
  }
  const points = sampleGeometry(geometry, 20); let length = 0;
  for (let i = 1; i < points.length; i++) length += Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.y - points[i - 1]!.y);
  let remaining = length / 2;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!; const b = points[i]!; const segment = Math.hypot(b.x - a.x, b.y - a.y);
    if (segment >= remaining && segment > 0) {
      const interpolate = (start: number, end: number) => {
        const delta = end - start; const product = delta * remaining;
        return start + (Number.isFinite(product) ? product / segment : delta * (remaining / segment));
      };
      return { x: interpolate(a.x, b.x), y: interpolate(a.y, b.y) };
    }
    remaining -= segment;
  }
  return { ...geometry.start };
}

/** Built-in paths use the caller's measured anchors. They do not perform obstacle avoidance or self-loop routing. */
export function buildWorkflowEdgeGeometry(type: WorkflowBuiltinEdgeType, ends: WorkflowEdgeEndpoints, options?: WorkflowVueEdgeGeometryOptions): WorkflowBuiltinEdgeGeometry {
  const { source, target, sourceSide, targetSide } = ends;
  if (![source.x, source.y, target.x, target.y].every(Number.isFinite) || !Object.hasOwn(normal, sourceSide) || !Object.hasOwn(normal, targetSide)) throw new TypeError('Invalid edge endpoints.');
  if (options) {
    if (options.compatibility !== 'vue-flow') throw new TypeError('Invalid edge geometry compatibility.');
    return buildVueWorkflowEdgeGeometry(type, ends, options);
  }
  let segments: PathSegment[];
  if (type === 'straight') segments = [{ type: 'L', to: { ...target } }];
  else if (type === 'bezier' || type === 'simplebezier') {
    const distance = Math.hypot(target.x - source.x, target.y - source.y);
    const sourceDistance = type === 'simplebezier' ? Math.abs(horizontal(sourceSide) ? target.x - source.x : target.y - source.y) / 2 : Math.max(25, distance / 2);
    const targetDistance = type === 'simplebezier' ? Math.abs(horizontal(targetSide) ? target.x - source.x : target.y - source.y) / 2 : Math.max(25, distance / 2);
    segments = [{ type: 'C', control1: move(source, sourceSide, sourceDistance), control2: move(target, targetSide, targetDistance), to: { ...target } }];
  } else if (type === 'step' || type === 'smoothstep') {
    const a = move(source, sourceSide, 20); const b = move(target, targetSide, 20); const points: Point[] = [{ ...source }, a];
    if (horizontal(sourceSide) !== horizontal(targetSide)) points.push(horizontal(sourceSide) ? { x: b.x, y: a.y } : { x: a.x, y: b.y });
    else if (horizontal(sourceSide)) {
      const x = sourceSide === targetSide ? (sourceSide === 'right' ? Math.max(a.x, b.x) : Math.min(a.x, b.x)) : (a.x + b.x) / 2;
      points.push({ x, y: a.y }, { x, y: b.y });
    } else {
      const y = sourceSide === targetSide ? (sourceSide === 'bottom' ? Math.max(a.y, b.y) : Math.min(a.y, b.y)) : (a.y + b.y) / 2;
      points.push({ x: a.x, y }, { x: b.x, y });
    }
    points.push(b, { ...target });
    const clean = points.filter((point, i) => !i || point.x !== points[i - 1]!.x || point.y !== points[i - 1]!.y);
    segments = [];
    for (let i = 1; i < clean.length; i++) {
      const previous = clean[i - 1]!; const current = clean[i]!; const next = clean[i + 1];
      if (type === 'smoothstep' && next && (previous.x !== next.x && previous.y !== next.y)) {
        const r = Math.min(8, Math.hypot(current.x - previous.x, current.y - previous.y) / 2, Math.hypot(next.x - current.x, next.y - current.y) / 2);
        const before = { x: current.x + Math.sign(previous.x - current.x) * r, y: current.y + Math.sign(previous.y - current.y) * r };
        const after = { x: current.x + Math.sign(next.x - current.x) * r, y: current.y + Math.sign(next.y - current.y) * r };
        segments.push({ type: 'L', to: before }, { type: 'Q', control: current, to: after });
      } else segments.push({ type: 'L', to: current });
    }
    if (!segments.length) segments.push({ type: 'L', to: { ...target } });
  } else throw new TypeError('Unknown built-in edge type.');
  const geometry = { start: { ...source }, segments };
  return { geometry, path: pathOf(geometry), label: labelPosition(geometry) };
}

/** Resolve explicit edge styles from routed endpoints while preserving floating paths and self-loop lanes. */
export function createWorkflowBuiltinRouteResolver(rects: readonly Rect[]) {
  const byId = new Map(rects.map(rect => [rect.id, rect]));
  const among = obstacleSets(rects, byId);
  const cache = new Map<string, Obstacle[]>();
  return (type: WorkflowBuiltinEdgeType | 'floating', base: Route, sourceId: string, targetId: string, options?: WorkflowVueEdgeGeometryOptions): Route => {
    if (type === 'floating' || sourceId === targetId || base.kind === 'self') return base;
    const source = byId.get(sourceId); const target = byId.get(targetId);
    if (!source || !target) throw new Error('Cannot resolve an edge without both endpoint rectangles.');
    const key = JSON.stringify([sourceId, targetId]);
    let obstacles = cache.get(key);
    if (!obstacles) { obstacles = obstaclesFor(among(sourceId, targetId).boxes, source, target); cache.set(key, obstacles); }
    const result = buildWorkflowEdgeGeometry(type, { source: base.source, target: base.target, sourceSide: base.sourceSide, targetSide: base.targetSide }, options);
    return { ...base, ...result, kind: 'curve', laneX: null, clear: !geometryEntersObstacles(result.geometry, obstacles) };
  };
}

export type WorkflowEdgeExecution = 'reached' | 'unfinished' | 'failed' | 'notTaken';
export interface WorkflowEdgeSemantics { source: string; target: string; label?: string; tone?: string; possible?: boolean; context?: boolean; failure?: boolean; execution?: WorkflowEdgeExecution; active?: boolean; selected?: boolean; traced?: boolean; dimmed?: boolean }
/** Direct fields take precedence over legacy fields in data, including explicit false/default values. */
export function normalizeWorkflowEdgeSemantics(edge: { source: string; target: string; label?: unknown; tone?: unknown; possible?: unknown; certainty?: unknown; context?: unknown; variant?: unknown; execution?: unknown; active?: unknown; selected?: unknown; traced?: unknown; dimmed?: unknown; data?: unknown }): WorkflowEdgeSemantics {
  const data = edge.data && typeof edge.data === 'object' && !Array.isArray(edge.data) ? edge.data as Record<string, unknown> : {};
  const label = edge.label ?? data.label; const tone = edge.tone ?? data.tone; const execution = edge.execution ?? data.execution;
  const possible = edge.possible ?? (edge.certainty != null ? edge.certainty === 'possible' : data.possible ?? (data.certainty === 'possible'));
  const context = edge.context ?? data.context; const variant = edge.variant ?? data.variant;
  return { source: edge.source, target: edge.target, ...(typeof label === 'string' ? { label } : {}), ...(typeof tone === 'string' ? { tone } : {}), ...(typeof possible === 'boolean' ? { possible } : {}), ...(typeof context === 'boolean' ? { context } : {}), ...(variant === 'failure' ? { failure: true } : {}), ...(execution === 'reached' || execution === 'unfinished' || execution === 'failed' || execution === 'notTaken' ? { execution } : {}), ...(edge.active === true ? { active: true } : {}), ...(edge.selected === true ? { selected: true } : {}), ...(edge.traced === true ? { traced: true } : {}), ...(edge.dimmed === true ? { dimmed: true } : {}) };
}
export interface WorkflowEdgePresentationOptions {
  /** Explicit host-defined semantic styles, avoiding arbitrary CSS variable construction from graph data. */
  tones?: Readonly<Record<string, { stroke: string; dash?: string }>>;
  executionColors?: Partial<Record<WorkflowEdgeExecution, string>>;
  reducedMotion?: boolean;
  name?: (edge: Readonly<Pick<WorkflowEdgeSemantics, 'source' | 'target' | 'label' | 'execution' | 'failure' | 'possible' | 'context'>>) => string;
}
/** `width` retains the historical numeric value; `cssWidth` carries the themed rendering width when present. */
export interface WorkflowEdgePresentation { stroke: string; width: number; cssWidth?: string; dash: string; cssDash?: string; cssAnimatedDash?: string; opacity: number; startMarker: 'diamond' | null; endMarker: 'open' | 'closed'; markerStroke: string; markerFill: string; failureMark: boolean; animate: boolean; accessibleName: string }

/**
 * Centre a failure mark beside the measured label bounds, or on the route label
 * point when no label is drawn. Measurements and design-provided sizes are graph units.
 */
export function workflowFailureMarkPosition(point: Point, label: { x: number; y: number; width: number; height: number } | null, mark: { size: number; gap: number }): Point {
  if (![point.x, point.y, mark.size, mark.gap].every(Number.isFinite) || mark.size <= 0 || mark.gap < 0 || (label && (![label.x, label.y, label.width, label.height].every(Number.isFinite) || label.width < 0 || label.height < 0))) throw new TypeError('Invalid failure mark measurements.');
  const result = label && label.width > 0 ? { x: label.x - mark.gap - mark.size / 2, y: point.y } : { ...point };
  if (!Number.isFinite(result.x) || !Number.isFinite(result.y)) throw new RangeError('Failure mark position exceeds the supported numeric range.');
  return result;
}

// Generic design tones are colors, not application-specific relation or status meanings.
const builtinEdgeTones: Readonly<Record<string, { stroke: string; dash: string }>> = {
  blue: { stroke: 'var(--graphkit-edge-tone-blue, var(--bh-color-blue-9))', dash: 'none' },
  red: { stroke: 'var(--graphkit-edge-tone-red, var(--bh-color-red-9))', dash: '2 4' },
  green: { stroke: 'var(--graphkit-edge-tone-green, var(--bh-color-green-9))', dash: '9 3 2 3' },
};

// Beehexa's workflow execution roles take precedence over family tone.
const executionInk: Readonly<Record<WorkflowEdgeExecution, string>> = {
  reached: 'var(--graphkit-edge-execution-reached, var(--bh-color-text))',
  unfinished: 'var(--graphkit-edge-execution-unfinished, var(--bh-diagram-log-unfinished))',
  failed: 'var(--graphkit-edge-execution-failed, var(--bh-diagram-fail-stroke))',
  notTaken: 'var(--graphkit-edge-execution-notTaken, var(--bh-diagram-nottaken-stroke))',
};

/** Resolves independent visual cues without requiring DOM or imposing a host's localization or animation. */
export function resolveWorkflowEdgePresentation(edge: WorkflowEdgeSemantics, options: WorkflowEdgePresentationOptions = {}): WorkflowEdgePresentation {
  const highlighted = !!(edge.active || edge.selected || edge.traced);
  const safeTone = edge.tone && !/[^A-Za-z0-9_-]/.test(edge.tone) ? edge.tone : undefined;
  const hostTone = safeTone && Object.hasOwn(options.tones ?? {}, safeTone) ? options.tones?.[safeTone] : undefined;
  const builtinTone = safeTone && !Object.hasOwn(options.tones ?? {}, safeTone) && Object.hasOwn(builtinEdgeTones, safeTone) ? builtinEdgeTones[safeTone] : undefined;
  const execution = ['reached', 'unfinished', 'failed', 'notTaken'].includes(edge.execution ?? '') ? edge.execution : undefined;
  const runDash = execution === 'unfinished' ? '4 3' : execution === 'notTaken' ? '6 3' : undefined;
  const fallback = edge.failure || execution === 'failed' ? 'var(--graphkit-edge-failure, var(--bh-diagram-fail-stroke))' : highlighted ? 'var(--graphkit-edge-active, var(--graphkit-accent, var(--bh-diagram-selection-ring)))' : workflowDefaultEdgeInk;
  const tone = hostTone ?? builtinTone ?? (safeTone ? { stroke: `var(--graphkit-edge-tone-${safeTone}, ${fallback})`, dash: 'none' } : undefined);
  const stroke = (execution && (options.executionColors?.[execution] || executionInk[execution])) || tone?.stroke || fallback;
  const cssTone = safeTone && !hostTone ? safeTone : undefined;
  const cssDash = execution === 'unfinished' ? 'var(--graphkit-edge-execution-unfinished-dash, 4 3)' : execution === 'notTaken' ? 'var(--graphkit-edge-execution-notTaken-dash, 6 3)' : cssTone ? `var(--graphkit-edge-tone-${cssTone}-dash, ${tone?.dash ?? 'none'})` : undefined;
  const cssAnimatedDash = cssTone && tone?.dash === 'none' && !runDash ? `var(--graphkit-edge-tone-${cssTone}-dash, 5)` : undefined;
  const dash = runDash ?? (tone ? tone.dash ?? 'none' : edge.failure ? '5 4' : edge.active ? '6 4' : 'none');
  const width = execution && execution !== 'notTaken' ? highlighted ? 3.75 : 2.25 : highlighted ? 2.25 : edge.context ? 1 : 1.5;
  const cssWidth = execution && execution !== 'notTaken' ? highlighted ? 'calc(var(--graphkit-edge-execution-width, var(--bh-border-width-focused, 2px)) + 1.5px)' : 'var(--graphkit-edge-execution-width, var(--bh-border-width-focused, 2px))' : !highlighted && edge.context ? 'var(--graphkit-edge-context-width, var(--bh-border-width-default, 1px))' : undefined;
  const parts = { source: edge.source, target: edge.target, ...(edge.label ? { label: edge.label } : {}), ...(execution ? { execution } : {}), ...(edge.failure ? { failure: true } : {}), ...(edge.possible ? { possible: true } : {}), ...(edge.context ? { context: true } : {}) };
  return { stroke, width, ...(cssWidth ? { cssWidth } : {}), dash, ...(cssDash ? { cssDash } : {}), ...(cssAnimatedDash ? { cssAnimatedDash } : {}), opacity: edge.dimmed ? 0.18 : edge.failure && !highlighted && !execution ? 0.55 : 1, startMarker: edge.possible ? 'diamond' : null, endMarker: edge.context ? 'open' : 'closed', markerStroke: stroke, markerFill: edge.context ? 'none' : stroke, failureMark: execution === 'failed' || (!!edge.failure && (!!tone || !!runDash)), animate: false, accessibleName: options.name?.(parts) ?? `Connection from ${edge.source} to ${edge.target}${edge.label ? `, ${edge.label}` : ''}${execution ? `, run ${execution}` : ''}${edge.failure ? ', failure' : ''}${edge.possible ? ', possible' : ''}${edge.context ? ', context' : ''}` };
}

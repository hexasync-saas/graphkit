import '@beehexa/graphkit/theme.css';
import { tokens } from '@beehexa/design-tokens';
import { createWorkflowCanvas, createWorkflowPersistence, createWorkflowRendererRegistry, registerWorkflowWhiteboardRenderers, createWorkflowWhiteboard, bindWorkflowWhiteboardPointer, bindWorkflowFreehandPointEditor, bindWhiteboardErasePreview, bindWhiteboardLassoPreview, whiteboardAnnotationAxisScale, copyWhiteboardAnnotationStyle, applyPathEdit, whiteboardEraserHitsRect, whiteboardEraserHitsPath, runWhiteboardHitInWorker, type WhiteboardPoint, type RouteGeometry, type WhiteboardErasePreviewTarget, type WorkflowCanvasRendererContext, type WorkflowCanvasNode, type WorkflowCanvasEdge, type WhiteboardTool, type WhiteboardTone } from '@beehexa/graphkit';
import { bindWorkflowHistory } from './history-binding.js';
import { explicitMarkerPaint } from './whiteboard-explicit-marker.js';
import { axisAlignedSweepMidpoint, canUseInteriorStroke, computedPathMatchesRoute, explicitMarkerBroadRadius, nextDown, nextUp, routeMayIntersectEraser } from './edge-eraser.js';
import { bindRouteSensitiveErase } from './route-sensitive-erase.js';
import { whiteboardVisibleNodes } from './whiteboard-visible.js';
import './style.css';

const get = <T extends HTMLElement>(id: string): T => { const element = document.getElementById(id); if (!element) throw new Error(`Missing ${id}.`); return element as T; };
const host = get<HTMLElement>('canvas'); const status = get<HTMLElement>('status'); const tool = get<HTMLSelectElement>('tool'); const decision = get<HTMLSelectElement>('decision');
const confirmErase = get<HTMLInputElement>('confirm-erase'); const additive = get<HTMLInputElement>('additive');
const number = (id: string) => { const input = get<HTMLInputElement>(id); if (!input.value || !Number.isFinite(input.valueAsNumber)) throw new TypeError(`Enter a finite ${id} coordinate.`); return input.valueAsNumber; };
const report = (error: unknown) => { status.textContent = `Could not complete action: ${error instanceof Error ? error.message : String(error)}`; };
const annotationStyle = () => { const tone = get<HTMLSelectElement>('annotation-tone').value; const field = get<HTMLInputElement>('annotation-width'); return copyWhiteboardAnnotationStyle({ ...(tone ? {tone: tone as WhiteboardTone} : {}), ...(field.value ? {strokeWidth: field.valueAsNumber} : {}) }); };
const choose = () => decision.value === 'reject' ? 'reject' : decision.value === 'defer' ? 'defer' : 'accept';
const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(failure => report(failure.error));
const unregister = registerWorkflowWhiteboardRenderers(registry);
const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'first', label: 'Example workflow step', position: { x: 40, y: 70 }, width: 180, height: 70 }, { id: 'next', label: 'Next workflow step', position: { x: 40, y: 350 }, width: 180, height: 70 }], edges: [{ id: 'first-next', source: 'first', target: 'next', type: 'straight' }] }, { renderers: registry, jumps: false });
const root = host.querySelector<HTMLElement>('.graphkit-canvas'); if (!root) throw new Error('Canvas was not mounted.');
get<HTMLSelectElement>('edge-type').addEventListener('change', event => {
  const type = (event.currentTarget as HTMLSelectElement).value;
  if (type === 'straight' || type === 'bezier' || type === 'smoothstep') try { history.edit(() => canvas.graphState.updateEdge('first-next', { type })); } catch (error) { syncSampleEdgeControls(); report(error); }
});
get<HTMLInputElement>('edge-dashed').addEventListener('change', event => {
  const dashed = (event.currentTarget as HTMLInputElement).checked;
  try { history.edit(() => canvas.graphState.updateEdge('first-next', edge => { const style = { ...edge.style }; if (dashed) style.strokeDasharray = '5 4'; else delete style.strokeDasharray; return { style }; })); } catch (error) { syncSampleEdgeControls(); report(error); }
});
const strokeProbe = document.createElement('span');
Object.assign(strokeProbe.style, { position: 'absolute', visibility: 'hidden', pointerEvents: 'none', width: 'var(--bh-border-width-selected)' }); root.append(strokeProbe);
const annotationStrokeRadius = (node: Readonly<WorkflowCanvasNode>) => {
  const value = (node.data as { whiteboard?: { style?: { strokeWidth?: number } } } | undefined)?.whiteboard?.style?.strokeWidth;
  const computed = Number.parseFloat(getComputedStyle(strokeProbe).width);
  const width = value ?? (Number.isFinite(computed) ? computed : Number.parseFloat(tokens.light['border.width.selected']));
  return width / (2 * canvas.getViewport().zoom);
};
// This playground owns the built-in edge renderers, disables jump links, and
// intentionally erases their routed centerline within the graph-space radius.
// Other hosts must resolve their own custom renderer, marker and stroke geometry.
// The canvas default head (decision 6): viewBox -0.5 -0.5 11 11, ref 9 5, userSpaceOnUse, square size resolved by the
// canvas from --bh-flow-edge-marker (16, 24, ...) and read here from the rendered marker, auto orientation, triangle
// M0 0 L10 5 L0 10 Z filled and optionally outlined (1 unit, miter). Unverified styles return undefined (no marker hit).
// The legacy 7x7 strokeWidth head is no longer rendered by the canvas (explicit markers have their own certifier).
const defaultMarkerHead = (path: SVGPathElement, pathStyle: CSSStyleDeclaration): { size: number; stroked: boolean } | undefined => {
  const reference = path.getAttribute('marker-end')?.match(/^url\(#([A-Za-z0-9_-]+)\)$/);
  if (!reference || pathStyle.markerEnd !== `url("#${reference[1]}")`) return;
  const marker = path.ownerDocument.getElementById(reference[1]!);
  if (!(marker instanceof SVGMarkerElement) || marker.childElementCount !== 1 || marker.getAttribute('viewBox') !== '-0.5 -0.5 11 11' || marker.getAttribute('refX') !== '9' || marker.getAttribute('refY') !== '5' || marker.getAttribute('markerUnits') !== 'userSpaceOnUse' || marker.getAttribute('orient') !== 'auto' || marker.hasAttribute('preserveAspectRatio')) return;
  const size = Number(marker.getAttribute('markerWidth'));
  if (!marker.getAttribute('markerWidth')?.trim() || !Number.isFinite(size) || size <= 0 || marker.getAttribute('markerHeight') !== marker.getAttribute('markerWidth') || marker.markerWidth.animVal.value !== size || marker.markerHeight.animVal.value !== size) return;
  const shape = marker.firstElementChild;
  if (!(shape instanceof SVGPathElement) || shape.getAttribute('d') !== 'M 0 0 L 10 5 L 0 10 z') return;
  const markerStyle = getComputedStyle(marker), paint = getComputedStyle(shape);
  const plain = (style: CSSStyleDeclaration) => style.visibility === 'visible' && Number(style.opacity) > 0 && style.clipPath === 'none' && style.clip === 'auto' && style.maskImage === 'none' && style.filter === 'none' && !style.contain.includes('paint') && (style.zoom === '1' || style.zoom === 'normal') && style.transform === 'none' && style.translate === 'none' && style.rotate === 'none' && style.scale === 'none' && style.offsetPath === 'none' && style.perspective === 'none' && style.animationName === 'none';
  const opaqueRgb = (value: string) => /^rgb\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*\)$/.test(value);
  const fill = markerStyle.display === 'inline' && paint.display === 'inline' && plain(markerStyle) && plain(paint) && ['hidden','clip'].includes(markerStyle.overflowX) && ['hidden','clip'].includes(markerStyle.overflowY) && paint.d === 'path("M 0 0 L 10 5 L 0 10 Z")' && opaqueRgb(paint.fill) && Number(paint.fillOpacity) > 0;
  if (!fill) return;
  if (paint.stroke === 'none') return { size, stroked: false };
  // Miter-joined 1-unit outline; both miter ratios (2.24 tip, 1.90 back) are below the limit, so the painted outline is the
  // triangle offset outward by 0.5 unit, then clipped by the viewBox square.
  const stroked = opaqueRgb(paint.stroke) && Number(paint.strokeOpacity) > 0 && paint.strokeWidth === '1px' && paint.strokeDasharray === 'none' && paint.strokeLinejoin === 'miter' && Number(paint.strokeMiterlimit) >= 2.25 && paint.vectorEffect === 'none';
  return stroked ? { size, stroked: true } : undefined;
};

type Pt = { x: number; y: number };
const defaultHeadUnitPolygon = (stroked: boolean): Pt[] => {
  if (!stroked) return [{ x: 0, y: 0 }, { x: 10, y: 5 }, { x: 0, y: 10 }];
  // Outward 0.5 offsets of edges x=0, y=x/2, y=10-x/2 (normal length sqrt(1.25)); miter vertices are their intersections.
  const k = 0.5 * Math.sqrt(1.25), tip = 10 + 2 * k, back = -0.5;
  const poly = [{ x: back, y: (back - 0) / 2 - k }, { x: tip, y: 5 }, { x: back, y: 10 - back / 2 + k }];
  // Clip to the viewBox square [-0.5, 10.5]^2 (Sutherland-Hodgman, convex).
  let out = poly;
  for (const [axis, limit, keepBelow] of [['x', 10.5, true], ['x', -0.5, false], ['y', 10.5, true], ['y', -0.5, false]] as const) {
    const input = out; out = [];
    const keep = (p: Pt) => keepBelow ? p[axis] <= limit : p[axis] >= limit;
    for (let i = 0; i < input.length; i++) {
      const p = input[i]!, q = input[(i + 1) % input.length]!;
      if (keep(p)) out.push(p);
      if (keep(p) !== keep(q)) { const t = (limit - p[axis]) / (q[axis] - p[axis]); out.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t }); }
    }
  }
  return out;
};
// Graph-space head polygon: orient=auto uses the terminal direction (last distinct control point to the endpoint).
const defaultHeadPolygon = (geometry: RouteGeometry, head: { size: number; stroked: boolean }): Pt[] | undefined => {
  const end = geometry.segments[geometry.segments.length - 1]?.to ?? geometry.start; let previous: Pt | undefined;
  for (let i = geometry.segments.length - 1; i >= 0 && !previous; i--) {
    const segment = geometry.segments[i]!, start = i === 0 ? geometry.start : geometry.segments[i - 1]!.to;
    const candidates = segment.type === 'C' ? [segment.control2, segment.control1, start] : segment.type === 'Q' ? [segment.control, start] : [start];
    previous = candidates.find(point => point.x !== segment.to.x || point.y !== segment.to.y);
  }
  const angle = previous ? Math.atan2(end.y - previous.y, end.x - previous.x) : 0, c = Math.cos(angle), s = Math.sin(angle), scale = head.size / 11;
  return defaultHeadUnitPolygon(head.stroked).map(p => { const u = (p.x - 9) * scale, v = (p.y - 5) * scale; return { x: end.x + c * u - s * v, y: end.y + s * u + c * v }; });
};
const segmentDistance = (p: Pt, a: Pt, b: Pt) => { const vx = b.x - a.x, vy = b.y - a.y, l = vx * vx + vy * vy; const t = l ? Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / l)) : 0; return Math.hypot(p.x - a.x - t * vx, p.y - a.y - t * vy); };
const segmentsCross = (a: Pt, b: Pt, c: Pt, d: Pt) => { const o = (p: Pt, q: Pt, r: Pt) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x)); return o(a, b, c) * o(a, b, d) <= 0 && o(c, d, a) * o(c, d, b) <= 0; };
// Brush capsule (segment from-to, radius) against the convex head polygon. Constant work per candidate edge.
const capsuleHitsPolygon = (from: Readonly<Pt>, to: Readonly<Pt>, radius: number, polygon: Pt[]) => {
  const inside = (p: Readonly<Pt>) => { let pos = false, neg = false; for (let i = 0; i < polygon.length; i++) { const a = polygon[i]!, b = polygon[(i + 1) % polygon.length]!; const v = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x); pos ||= v > 0; neg ||= v < 0; } return !(pos && neg); };
  if (inside(from) || inside(to)) return true;
  return polygon.some((a, i) => { const b = polygon[(i + 1) % polygon.length]!; return segmentsCross(from, to, a, b) || segmentDistance(a, from, to) <= radius || segmentDistance(b, from, to) <= radius || segmentDistance(from, a, b) <= radius || segmentDistance(to, a, b) <= radius; });
};
const edgeStrokeRadius = (id: string, geometry: RouteGeometry, from: Readonly<WhiteboardPoint>, to: Readonly<WhiteboardPoint>, radius: number) => {
  const escape = root.ownerDocument.defaultView?.CSS?.escape;
  const path = escape ? root.querySelector<SVGPathElement>(`path[data-edge-id="${escape(id)}"]`) : null;
  let strokeRadius = 0; let strokeMode: 'round' | 'axis-butt' | 'axis-dash' | 'rational-dash' | 'axis-round-dash' | 'rational-round-dash' | 'axis-pattern-butt' | 'axis-pattern-round' | 'line-pattern-butt' | 'line-pattern-round' = 'round'; let dash: {length:number;gap:number;offset:number} | undefined; let dashPattern: {values:number[];offset:number} | undefined; let nativeStroke = false; let nativeStrokeWidth = 0; let axisDefaultEndMarkerStrokeWidth: number | undefined; let axisDefaultEndMarkerOutline = false; let orientedDefaultEndMarkerStrokeWidth: number | undefined; let orientedDefaultEndMarkerOutline = false; let defaultHead: { size: number; stroked: boolean } | undefined; let orientedExplicitEndMarker: { edgeStrokeWidth: number; closed: boolean; size: number; units: 'strokeWidth' | 'userSpaceOnUse'; direction?: 0 | 90 | 180 | 270 } | undefined;
  if (path) {
    const style = getComputedStyle(path); const matrix = typeof path.getScreenCTM === 'function' ? path.getScreenCTM() : null; const width = Number.parseFloat(style.strokeWidth);
    const rect = root.getBoundingClientRect();
    // CTM maps path coordinates to screen pixels. Round every bound outward;
    // only use painted stroke when the complete brush is provably unclipped.
    const withinCanvas = (() => {
      if (!matrix || matrix.a <= 0 || matrix.a !== matrix.d || matrix.b !== 0 || matrix.c !== 0) return false;
      const lower = (coordinate: number, offset: number) => nextDown(nextDown(matrix.a * coordinate) + offset);
      const upper = (coordinate: number, offset: number) => nextUp(nextUp(matrix.a * coordinate) + offset);
      const screenRadius = nextUp(radius * matrix.a);
      const left = nextDown(Math.min(lower(from.x,matrix.e),lower(to.x,matrix.e)) - screenRadius);
      const right = nextUp(Math.max(upper(from.x,matrix.e),upper(to.x,matrix.e)) + screenRadius);
      const top = nextDown(Math.min(lower(from.y,matrix.f),lower(to.y,matrix.f)) - screenRadius);
      const bottom = nextUp(Math.max(upper(from.y,matrix.f),upper(to.y,matrix.f)) + screenRadius);
      return [left,right,top,bottom,screenRadius].every(Number.isFinite) && left >= nextUp(Math.max(rect.left,0)) && right <= nextDown(Math.min(rect.right,innerWidth)) && top >= nextUp(Math.max(rect.top,0)) && bottom <= nextDown(Math.min(rect.bottom,innerHeight));
    })();
    const scene = root.querySelector('[data-workflow-scene]');
    let unclipped = !!scene;
    for (let element: Element | null = path; element; element = element.parentElement) {
      const current = getComputedStyle(element);
      const clippedOverflow = element !== path && element !== root && [current.overflowX,current.overflowY].some(value => ['hidden','clip','scroll','auto'].includes(value));
      const roundedRoot = element === root && [current.borderTopLeftRadius,current.borderTopRightRadius,current.borderBottomLeftRadius,current.borderBottomRightRadius].some(value => value !== '0px');
      const borderedRoot = element === root && [current.borderTopWidth,current.borderRightWidth,current.borderBottomWidth,current.borderLeftWidth].some(value => value !== '0px');
      const uncertainRoot = element === root && (![current.overflowX,current.overflowY].every(value => value === 'hidden' || value === 'clip') || root.clientWidth !== rect.width || root.clientHeight !== rect.height || root.scrollLeft !== 0 || root.scrollTop !== 0);
      if (current.display === 'none' || current.visibility !== 'visible' || Number(current.opacity) === 0 || current.clipPath !== 'none' || current.clip !== 'auto' || current.maskImage !== 'none' || current.filter !== 'none' || current.contain.includes('paint') || (current.zoom !== '1' && current.zoom !== 'normal') || (element !== scene && current.transform !== 'none') || current.translate !== 'none' || current.rotate !== 'none' || current.scale !== 'none' || current.offsetPath !== 'none' || current.perspective !== 'none' || (element instanceof SVGSVGElement && element.hasAttribute('viewBox')) || clippedOverflow || roundedRoot || borderedRoot || uncertainRoot) { unclipped = false; break; }
    }
    if (unclipped && withinCanvas && matrix && matrix.a > 0 && matrix.a === matrix.d && matrix.b === 0 && matrix.c === 0 && computedPathMatchesRoute(style.d, geometry) && style.fill === 'none' && style.vectorEffect === 'none' && /^rgb\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*\)$/.test(style.stroke) && Number(style.strokeOpacity) > 0 && style.strokeWidth.endsWith('px') && Number.isFinite(width) && width > 0) {
      const segment = geometry.segments.length === 1 ? geometry.segments[0] : undefined;
      const axisLine = segment?.type === 'L' && (geometry.start.x === segment.to.x || geometry.start.y === segment.to.y);
      const dashOffset = Number.parseFloat(style.strokeDashoffset);
      const dashLength = /^5px\s*,\s*4px$/.test(style.strokeDasharray) ? 5 : /^0px\s*,\s*4px$/.test(style.strokeDasharray) && style.strokeLinecap === 'round' ? 0 : undefined;
      const patternText=style.strokeDasharray.split(',').map(value=>value.trim());
      const parsedPattern=patternText.every(value=>/^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?px$/i.test(value)) ? patternText.map(value=>Number.parseFloat(value)) : [];
      const patternReady=parsedPattern.length>0 && parsedPattern.every(value=>Number.isFinite(value)&&value>=0&&Math.fround(value)===value) && style.strokeDashoffset.endsWith('px') && dashOffset===0 && style.animationName==='none' && !path.hasAttribute('pathLength') && (!style.getPropertyValue('path-length') || style.getPropertyValue('path-length')==='none');
      const fixedDash = dashLength !== undefined && patternReady;
      // Painted dash pattern as Chromium renders it: lengths are stored as float32, so non-fround authored values
      // (2.1px) paint at Math.fround(value); percentages resolve against the nearest SVG viewport's normalized
      // diagonal sqrt((w^2+h^2)/2); a px dash offset is applied the same way. Unresolvable inputs keep the fallback.
      const viewport = path.ownerSVGElement;
      const viewportDiagonal = viewport && !viewport.hasAttribute('viewBox') ? Math.sqrt((viewport.width.animVal.value ** 2 + viewport.height.animVal.value ** 2) / 2) : NaN;
      const paintedLength = (text: string) => { const match = /^((?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)(px|%)$/i.exec(text); if (!match) return NaN; const value = Number(match[1]); return Math.fround(match[2] === '%' ? value / 100 * viewportDiagonal : value); };
      const paintedPattern = style.strokeDasharray === 'none' ? [] : patternText.map(paintedLength);
      const paintedOffset = paintedLength(style.strokeDashoffset);
      const paintedPatternReady = paintedPattern.length > 0 && paintedPattern.every(value => Number.isFinite(value) && value >= 0) && paintedPattern.some(value => value > 0) && Number.isFinite(paintedOffset) && style.animationName === 'none' && !path.hasAttribute('pathLength') && (!style.getPropertyValue('path-length') || style.getPropertyValue('path-length') === 'none');
      if (style.strokeDasharray === 'none' && axisLine && style.strokeLinecap === 'butt') {
        strokeRadius = width / 2; strokeMode = 'axis-butt';
      }
      else if (style.strokeDasharray === 'none' && canUseInteriorStroke(geometry, from, to, radius, width / 2)) strokeRadius = width / 2;
      else if (fixedDash && segment?.type === 'L' && style.strokeLinecap === 'butt') { strokeRadius = width / 2; strokeMode = axisLine ? 'axis-dash' : 'rational-dash'; dash = {length:dashLength!,gap:4,offset:dashOffset}; }
      // Native point-in-stroke uses the browser's own dashed path geometry.
      // This is a positive-only endpoint check, not a swept-brush intersection.
      if (style.strokeDasharray !== 'none' && style.animationName === 'none' && segment && typeof path.isPointInStroke === 'function') {
        const Point = root.ownerDocument.defaultView?.DOMPoint;
        if (Point) { const midpoint = axisAlignedSweepMidpoint(from, to); nativeStrokeWidth = width; nativeStroke = path.isPointInStroke(new Point(from.x,from.y)) || path.isPointInStroke(new Point(to.x,to.y)) || (!!midpoint && path.isPointInStroke(new Point(midpoint.x,midpoint.y))); }
      }
      if (fixedDash && segment?.type === 'L' && style.strokeLinecap === 'round') { strokeRadius = width / 2; strokeMode = axisLine ? 'axis-round-dash' : 'rational-round-dash'; dash = {length:dashLength!,gap:4,offset:dashOffset}; }
      if (paintedPatternReady && !fixedDash && segment?.type==='L' && (style.strokeLinecap==='butt' || style.strokeLinecap==='round')) { strokeRadius=width/2; strokeMode=axisLine?(style.strokeLinecap==='round'?'axis-pattern-round':'axis-pattern-butt'):(style.strokeLinecap==='round'?'line-pattern-round':'line-pattern-butt'); dashPattern={values:paintedPattern,offset:paintedOffset}; }
      const explicit = explicitMarkerPaint(path,style);
      if (explicit) orientedExplicitEndMarker = { edgeStrokeWidth: width, ...explicit };
      // Default head: certified only under the same unclipped, route-matching gate as the stroke itself.
      if (!explicit) defaultHead = defaultMarkerHead(path,style);
    }
  }
  return { strokeRadius, strokeMode, dash, dashPattern, nativeStroke, nativeStrokeWidth, axisDefaultEndMarkerStrokeWidth, axisDefaultEndMarkerOutline, orientedDefaultEndMarkerStrokeWidth, orientedDefaultEndMarkerOutline, orientedExplicitEndMarker, defaultHead };
};
const edgeIntersects = (id: string, geometry: RouteGeometry, from: Readonly<WhiteboardPoint>, to: Readonly<WhiteboardPoint>, radius: number, signal: AbortSignal) => {
  const zoom = canvas.getViewport().zoom, { strokeRadius, strokeMode, dash, dashPattern, nativeStroke, nativeStrokeWidth, axisDefaultEndMarkerStrokeWidth, axisDefaultEndMarkerOutline, orientedDefaultEndMarkerStrokeWidth, orientedDefaultEndMarkerOutline, orientedExplicitEndMarker, defaultHead } = edgeStrokeRadius(id, geometry, from, to, radius);
  // The default head is tested synchronously against the rendered, certified marker: no worker job, so no stale result.
  if (defaultHead) { const polygon = defaultHeadPolygon(geometry, defaultHead); if (polygon && capsuleHitsPolygon(from, to, radius, polygon)) return Promise.resolve(true); }
  const markerWidth = axisDefaultEndMarkerStrokeWidth ?? orientedDefaultEndMarkerStrokeWidth;
  const explicitScale = orientedExplicitEndMarker?.units === 'strokeWidth' ? orientedExplicitEndMarker.edgeStrokeWidth : 1;
  const explicitBound = orientedExplicitEndMarker ? explicitMarkerBroadRadius(orientedExplicitEndMarker.size, explicitScale) : 0;
  const broadStroke = Math.max(strokeRadius, markerWidth === undefined ? 0 : nextUp(markerWidth * 8), explicitBound);
  if (!nativeStroke && !routeMayIntersectEraser(geometry, from, to, radius, broadStroke)) return Promise.resolve(false);
  return runWhiteboardHitInWorker(
    () => new Worker(new URL('./geometry-worker.js', import.meta.url), { type: 'module' }),
    { type: 'route', from, to, geometry, radius, strokeRadius, strokeMode, dash, dashPattern, axisDefaultEndMarkerStrokeWidth, axisDefaultEndMarkerOutline, orientedDefaultEndMarkerStrokeWidth, orientedDefaultEndMarkerOutline, orientedExplicitEndMarker }, signal,
  ).then(hit => {
    if (signal.aborted) return false;
    const latest = edgeStrokeRadius(id, geometry, from, to, radius);
    if (canvas.getViewport().zoom !== zoom || latest.strokeRadius !== strokeRadius || latest.strokeMode !== strokeMode || latest.nativeStroke !== nativeStroke || latest.nativeStrokeWidth !== nativeStrokeWidth || latest.dashPattern?.offset !== dashPattern?.offset || latest.dashPattern?.values.length !== dashPattern?.values.length || (dashPattern && latest.dashPattern?.values.some((value,index)=>value!==dashPattern.values[index])) || latest.dash?.length !== dash?.length || latest.dash?.gap !== dash?.gap || latest.dash?.offset !== dash?.offset || latest.axisDefaultEndMarkerStrokeWidth !== axisDefaultEndMarkerStrokeWidth || latest.axisDefaultEndMarkerOutline !== axisDefaultEndMarkerOutline || latest.orientedDefaultEndMarkerStrokeWidth !== orientedDefaultEndMarkerStrokeWidth || latest.orientedDefaultEndMarkerOutline !== orientedDefaultEndMarkerOutline || latest.orientedExplicitEndMarker?.edgeStrokeWidth !== orientedExplicitEndMarker?.edgeStrokeWidth || latest.orientedExplicitEndMarker?.closed !== orientedExplicitEndMarker?.closed || latest.orientedExplicitEndMarker?.size !== orientedExplicitEndMarker?.size || latest.orientedExplicitEndMarker?.units !== orientedExplicitEndMarker?.units || latest.orientedExplicitEndMarker?.direction !== orientedExplicitEndMarker?.direction) { whiteboard.cancel(); return false; }
    return hit || nativeStroke;
  });
};
const history = bindWorkflowHistory(canvas);
const syncSampleEdgeControls = () => {
  const edge=canvas.graphState.getEdge('first-next'); const type=get<HTMLSelectElement>('edge-type'); const dashed=get<HTMLInputElement>('edge-dashed');
  type.disabled = dashed.disabled = !edge;
  if (!edge) return;
  type.value = edge.type === 'bezier' || edge.type === 'smoothstep' ? edge.type : 'straight';
  dashed.checked = !!edge.style?.strokeDasharray && edge.style.strokeDasharray !== 'none';
};
const stopSampleEdgeControls=canvas.graphState.subscribeChanges(syncSampleEdgeControls);syncSampleEdgeControls();
const pointEditor = bindWorkflowFreehandPointEditor(canvas, { request: choose, transact: operation => history.edit(operation), onOutcome: outcome => { status.textContent = `Edit freehand point: ${outcome}.`; }, onError: report });
let sequence = 0; let visibleForGesture = new Set<string>();
const whiteboard = createWorkflowWhiteboard({
  state: canvas.graphState,
  bounds: node => visibleForGesture.has(node.id) ? canvas.getNodeBounds(node.id) ?? null : null,
  createId: () => { let id: string; do { id = `annotation-${++sequence}`; } while (canvas.graphState.getNode(id)); return id; },
  annotationStyle, annotationStrokeRadius, request: choose, confirmErase: () => confirmErase.checked, transact: operation => history.edit(operation), eraserRadius: () => 8 / canvas.getViewport().zoom,
  canErase: () => true,
  graphErase: {
    edgeIntersectsStrokeAsync: (edge, from, to, radius, signal) => {
      const geometry = canvas.getEdgeRoute(edge.id)?.geometry;
      return geometry ? edgeIntersects(edge.id, geometry, from, to, radius, signal) : Promise.resolve(false);
    },
    confirm: selection => {
      if (!confirmErase.checked) return false;
      const graphNodes = selection.nodes.filter(node => node.type !== 'whiteboard-rectangle' && node.type !== 'whiteboard-freehand');
      if (!graphNodes.length && !selection.edges.length) return true;
      const entries = [...selection.nodes.map(node => `Node: ${node.label} (${node.id})`), ...selection.edges.map(edge => `Edge: ${edge.id} (${edge.source} → ${edge.target})`)];
      return window.confirm(`Erase these elements?\n\n${entries.join('\n')}`);
    },
  },
});
const stopRouteSensitiveErase = bindRouteSensitiveErase(canvas, whiteboard);
const pointer = bindWorkflowWhiteboardPointer({ root, session: whiteboard, screenToFlowPosition: point => canvas.screenToFlowPosition(point), onError: report });
const unsubscribe = whiteboard.subscribe(event => {
  if (event.type === 'start') {
    visibleForGesture = whiteboardVisibleNodes(canvas.graphState.getSnapshot().nodes, id => canvas.getNodeBounds(id), canvas.getNodeGeometryPolicy());
  }
  if (event.type === 'end' || event.type === 'cancel') status.textContent = `${event.tool}: ${event.outcome ?? 'cancelled'}.`;
});
const erasePreview = bindWhiteboardErasePreview({
  session: whiteboard, state: canvas.graphState, radius: () => 8 / canvas.getViewport().zoom,
  targets: snapshot => {
    const result: WhiteboardErasePreviewTarget[] = [];
    for (const node of snapshot.nodes) {
      if (node.hidden || node.deletable === false || !visibleForGesture.has(node.id)) continue;
      const bounds = canvas.getNodeBounds(node.id); if (!bounds) continue;
      const data = node.data as { whiteboard?: { kind?: string; points?: { x: number; y: number }[]; originalWidth?: number; originalHeight?: number } } | undefined;
      const annotation = data?.whiteboard;
      const path = annotation?.kind === 'freehand' && Array.isArray(annotation.points) ? (() => {
        const sx = whiteboardAnnotationAxisScale(bounds.width, annotation.originalWidth); const sy = whiteboardAnnotationAxisScale(bounds.height, annotation.originalHeight);
        return annotation.points!.map(point => ({ x: bounds.x + point.x * sx, y: bounds.y + point.y * sy }));
      })() : null;
      const isAnnotation = node.type === 'whiteboard-freehand' || node.type === 'whiteboard-rectangle';
      result.push({ id: node.id, kind: 'node', ...(isAnnotation ? {} : { bounds }), intersects: (from, to, radius) => { const total = radius + (isAnnotation ? annotationStrokeRadius(node) : 0); return path ? whiteboardEraserHitsPath(from, to, path, total) : whiteboardEraserHitsRect(from, to, bounds, total); } });
    }
    for (const edge of snapshot.edges) {
      if (edge.hidden || edge.deletable === false) continue;
      const geometry = canvas.getEdgeRoute(edge.id)?.geometry;
      if (!geometry) continue;
      result.push({ id: edge.id, kind: 'edge', intersects: () => false,
        intersectsAsync: (from, to, radius, signal) => edgeIntersects(edge.id, geometry, from, to, radius, signal) });
    }
    return result;
  },
  onError: report,
  onChange: preview => {
    const nodeIds = new Set(preview.nodes), edgeIds = new Set(preview.edges);
    for (const element of root.querySelectorAll<HTMLElement | SVGElement>('[data-node-id], [data-edge-id]')) {
      const id = element.getAttribute('data-node-id'); const edge = element.getAttribute('data-edge-id');
      element.toggleAttribute('data-erase-preview', id !== null ? nodeIds.has(id) : edge !== null && edgeIds.has(edge));
    }
    if (nodeIds.size || edgeIds.size) status.textContent = `Erase preview: ${nodeIds.size} nodes, ${edgeIds.size} edges. Confirmation determines the final deletion.`;
  },
});
let lassoElements = new Map<string, HTMLElement>();
const lassoPreview = bindWhiteboardLassoPreview({
  session: whiteboard, state: canvas.graphState, mode: 'partial',
  targets: snapshot => {
    lassoElements = new Map([...root.querySelectorAll<HTMLElement>('[data-node-id]')].map(element => [element.dataset.nodeId!, element]));
    return snapshot.nodes.flatMap(node => {
      if (node.hidden || node.selectable === false || !visibleForGesture.has(node.id)) return [];
      const rect = canvas.getNodeBounds(node.id); return rect ? [{ id: node.id, rect }] : [];
    });
  },
  onChange: delta => {
    for (const id of delta.removed) lassoElements.get(id)?.removeAttribute('data-lasso-preview');
    for (const id of delta.added) lassoElements.get(id)?.setAttribute('data-lasso-preview', '');
  },
});
tool.addEventListener('change', () => { try { whiteboard.setTool(tool.value as WhiteboardTool); pointEditor.setEnabled(tool.value === 'select'); status.textContent = `${tool.value} tool selected.`; } catch (error) { report(error); } });
get<HTMLButtonElement>('apply-coordinates').addEventListener('click', () => {
  try {
    const start = { x: number('start-x'), y: number('start-y') }; const end = { x: number('end-x'), y: number('end-y') };
    if (!whiteboard.begin(start, { additive: additive.checked })) { status.textContent = 'Choose a drawing, lasso, or eraser tool first.'; return; }
    if (whiteboard.getTool() === 'lasso') { whiteboard.move({ x: end.x, y: start.y }); whiteboard.move(end); whiteboard.move({ x: start.x, y: end.y }); }
    void whiteboard.end(whiteboard.getTool() === 'lasso' ? start : end).catch(report);
  } catch (error) { report(error); }
});
get<HTMLButtonElement>('apply-path').addEventListener('click', () => {
  try {
    const selected = whiteboard.getTool();
    if (selected !== 'freehand' && selected !== 'lasso' && selected !== 'erase') throw new Error('Choose freehand, lasso, or eraser for path points.');
    const lines = get<HTMLTextAreaElement>('path-points').value.trim().split(/\r?\n/);
    const points = lines.map((line, index) => {
      const parts = line.split(',').map(part => part.trim());
      if (parts.length !== 2 || parts.some(part => !part || !Number.isFinite(Number(part)))) throw new TypeError(`Enter finite X, Y coordinates on line ${index + 1}.`);
      return { x: Number(parts[0]), y: Number(parts[1]) };
    });
    if (selected === 'lasso' && points.length < 3) throw new Error('A lasso needs at least three points.');
    if (!whiteboard.begin(points[0]!, { additive: additive.checked })) return;
    for (const point of points.slice(1)) whiteboard.move(point);
    void whiteboard.end().catch(report);
  } catch (error) { report(error); }
});
get<HTMLButtonElement>('apply-annotation-style').addEventListener('click', () => {
  try {
    const style = annotationStyle(); const before = canvas.graphState.getSnapshot();
    let count = 0;
    const nodes = before.nodes.map(node => {
      if (!node.selected || (node.type !== 'whiteboard-freehand' && node.type !== 'whiteboard-rectangle')) return node;
      const data = node.data as { whiteboard?: Record<string, unknown> } | undefined;
      if (!data?.whiteboard) return node;
      count++; return { ...node, data: { ...data, whiteboard: { ...data.whiteboard, style } } };
    });
    if (!count) { status.textContent = 'Select an annotation to change its style.'; return; }
    const outcome = history.edit(() => applyPathEdit(canvas.graphState, { before, after: { ...before, nodes } }, choose));
    status.textContent = `Annotation style: ${outcome}.`;
  } catch (error) { report(error); }
});
get<HTMLButtonElement>('undo').addEventListener('click', () => { try { status.textContent = `Undo: ${history.undo(choose)}.`; } catch (error) { report(error); } });
get<HTMLButtonElement>('redo').addEventListener('click', () => { try { status.textContent = `Redo: ${history.redo(choose)}.`; } catch (error) { report(error); } });
const persistence = createWorkflowPersistence({ load: () => localStorage.getItem('workflow-whiteboard-graph'), save: value => { if (value === null) localStorage.removeItem('workflow-whiteboard-graph'); else localStorage.setItem('workflow-whiteboard-graph', value); } });
get<HTMLButtonElement>('save').addEventListener('click', () => { void persistence.saveGraph(canvas.getSnapshot(), canvas.getViewport()).then(() => { status.textContent = 'Graph saved.'; }, report); });
get<HTMLButtonElement>('restore').addEventListener('click', () => { void persistence.restoreGraph<WorkflowCanvasNode, WorkflowCanvasEdge>().then(document => { if (!document) { status.textContent = 'No saved graph.'; return; } whiteboard.cancel(); canvas.setGraph(document.graph); canvas.setViewport(document.viewport); status.textContent = 'Graph restored.'; }, report); });
window.addEventListener('pagehide', event => { if (!event.persisted) { lassoPreview.destroy(); erasePreview.destroy(); stopRouteSensitiveErase(); stopSampleEdgeControls(); strokeProbe.remove(); unsubscribe(); pointer.destroy(); pointEditor.destroy(); whiteboard.dispose(); history.dispose(); canvas.destroy(); unregister(); } });

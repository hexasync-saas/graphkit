import { whiteboardEraserHitsIrrationalDashedStroke } from './whiteboard-irrational-dash-hit.js';
import { whiteboardEraserHitsRationalDashedStroke } from './whiteboard-rational-dash-hit.js';
import { whiteboardEraserHitsRoute } from './whiteboard-bezier-hit.js';
import { whiteboardEraserHitsDiagonalPatternStroke } from './whiteboard-diagonal-multipattern-hit.js';
import { whiteboardEraserHitsAxisPatternStroke } from './whiteboard-axis-multipattern-hit.js';
import { whiteboardEraserHitsAxisSquareDashedStroke } from './whiteboard-axis-square-dash-hit.js';
import { whiteboardEraserHitsAxisRoundDashedStroke } from './whiteboard-axis-round-dash-hit.js';
import { whiteboardEraserHitsAxisDashedStroke } from './whiteboard-axis-dash-sweep-hit.js';
import { whiteboardPointHitsAxisDashedStroke } from './whiteboard-axis-dash-point-hit.js';
import { whiteboardEraserHitsAxisButtStroke } from './whiteboard-axis-butt-hit.js';
import { whiteboardEraserHitsAxisDefaultMarkerFill } from './whiteboard-axis-marker-fill-hit.js';
import { whiteboardEraserHitsAxisDefaultMarkerOutline } from './whiteboard-axis-marker-outline-hit.js';
import { whiteboardEraserHitsCanvasDefaultMarker, whiteboardEraserHitsOrientedDefaultMarker, whiteboardEraserHitsOrientedExplicitMarker } from './whiteboard-oriented-marker-hit.js';
import { whiteboardEraserHitsFilledEllipse, type WhiteboardFilledEllipse } from './whiteboard-ellipse-hit.js';
import type { WhiteboardPoint } from './whiteboard-geometry.js';
import type { RouteGeometry } from './routing/geometry.js';

/**
 * Serializable graph-space job. A route describes its centerline only.
 * `canvasDefaultEndMarker` is the canvas default arrow, `WORKFLOW_DEFAULT_END_MARKER`, with a `size`-unit marker box;
 * `outline` defaults to `true`, the 1-unit outline the canvas paints on its edges; `false` models the fill only.
 * The `axisDefaultEndMarker*` and `orientedDefaultEndMarker*` options are the legacy 7×7 stroke-width arrow.
 */
export type WhiteboardGeometryWorkerJob =
  | { type: 'route'; from: WhiteboardPoint; to: WhiteboardPoint; geometry: RouteGeometry; radius: number; strokeRadius?: number; strokeMode?: 'round' | 'axis-butt' | 'axis-dash-point' | 'axis-dash' | 'rational-dash' | 'axis-round-dash' | 'rational-round-dash' | 'axis-pattern-butt' | 'axis-pattern-round' | 'axis-pattern-square' | 'line-pattern-butt' | 'line-pattern-round' | 'line-pattern-square' | 'axis-square-dash' | 'line-square-dash'; dashPattern?: { values: number[]; offset: number }; dash?: { length: number; gap: number; offset: number }; axisDefaultEndMarkerStrokeWidth?: number; axisDefaultEndMarkerOutline?: boolean; orientedDefaultEndMarkerStrokeWidth?: number; orientedDefaultEndMarkerOutline?: boolean; orientedExplicitEndMarker?: { edgeStrokeWidth: number; closed: boolean; size?: number; units?: 'strokeWidth' | 'userSpaceOnUse'; direction?: 0 | 90 | 180 | 270 }; canvasDefaultEndMarker?: { size: number; outline?: boolean } }
  | { type: 'ellipse'; from: WhiteboardPoint; to: WhiteboardPoint; ellipse: WhiteboardFilledEllipse; radius: number };

// Dedicated module worker entry point. Host code chooses its worker URL/factory;
// the main-thread adapter terminates the worker on completion or cancellation.
const worker = globalThis as unknown as { addEventListener(type: 'message', callback: (event: MessageEvent<WhiteboardGeometryWorkerJob>) => void): void; postMessage(value: { hit: boolean }): void };
worker.addEventListener('message', event => {
  const job = event.data;
  if (!job || (job.type !== 'route' && job.type !== 'ellipse')) throw new TypeError('Invalid whiteboard geometry worker job.');
  let hit: boolean;
  if (job.type === 'route') {
    if (job.strokeMode !== undefined && job.strokeMode !== 'round' && job.strokeMode !== 'axis-butt' && job.strokeMode !== 'axis-dash-point' && job.strokeMode !== 'axis-dash' && job.strokeMode !== 'rational-dash' && job.strokeMode !== 'axis-round-dash' && job.strokeMode !== 'rational-round-dash' && job.strokeMode !== 'axis-pattern-butt' && job.strokeMode !== 'axis-pattern-round' && job.strokeMode !== 'axis-pattern-square' && job.strokeMode !== 'line-pattern-butt' && job.strokeMode !== 'line-pattern-round' && job.strokeMode !== 'line-pattern-square' && job.strokeMode !== 'axis-square-dash' && job.strokeMode !== 'line-square-dash') throw new TypeError('Invalid route stroke mode.');
    if (job.axisDefaultEndMarkerOutline !== undefined && typeof job.axisDefaultEndMarkerOutline !== 'boolean') throw new TypeError('Invalid axis default marker outline flag.');
    if (job.axisDefaultEndMarkerOutline && job.axisDefaultEndMarkerStrokeWidth === undefined) throw new TypeError('Marker outline requires an edge stroke width.');
    if (job.orientedDefaultEndMarkerOutline !== undefined && typeof job.orientedDefaultEndMarkerOutline !== 'boolean') throw new TypeError('Invalid oriented default marker outline flag.');
    if (job.orientedDefaultEndMarkerOutline && job.orientedDefaultEndMarkerStrokeWidth === undefined) throw new TypeError('Marker outline requires an edge stroke width.');
    if (job.axisDefaultEndMarkerStrokeWidth !== undefined && job.orientedDefaultEndMarkerStrokeWidth !== undefined) throw new TypeError('Select one default marker geometry.');
    const canvasMarker = job.canvasDefaultEndMarker;
    if (canvasMarker !== undefined && (!canvasMarker || typeof canvasMarker !== 'object' || !Number.isFinite(canvasMarker.size) || canvasMarker.size <= 0 || (canvasMarker.outline !== undefined && typeof canvasMarker.outline !== 'boolean'))) throw new TypeError('Invalid canvas default marker geometry.');
    if (canvasMarker !== undefined && (job.axisDefaultEndMarkerStrokeWidth !== undefined || job.orientedDefaultEndMarkerStrokeWidth !== undefined || job.orientedExplicitEndMarker !== undefined)) throw new TypeError('Select one end marker geometry.');
    const axisMarkerHit = job.axisDefaultEndMarkerStrokeWidth === undefined ? false : job.axisDefaultEndMarkerOutline
      ? whiteboardEraserHitsAxisDefaultMarkerOutline(job.from,job.to,job.geometry,job.radius,job.axisDefaultEndMarkerStrokeWidth)
      : whiteboardEraserHitsAxisDefaultMarkerFill(job.from,job.to,job.geometry,job.radius,job.axisDefaultEndMarkerStrokeWidth);
    const explicitMarker = job.orientedExplicitEndMarker;
    if (explicitMarker !== undefined && (!explicitMarker || !Number.isFinite(explicitMarker.edgeStrokeWidth) || explicitMarker.edgeStrokeWidth < 0 || typeof explicitMarker.closed !== 'boolean' || (explicitMarker.direction !== undefined && ![0,90,180,270].includes(explicitMarker.direction)) || (explicitMarker.size !== undefined && (!Number.isFinite(explicitMarker.size) || explicitMarker.size < 0)) || (explicitMarker.units !== undefined && explicitMarker.units !== 'strokeWidth' && explicitMarker.units !== 'userSpaceOnUse') || job.axisDefaultEndMarkerStrokeWidth !== undefined || job.orientedDefaultEndMarkerStrokeWidth !== undefined)) throw new TypeError('Invalid explicit marker geometry.');
    const markerHit = canvasMarker ? whiteboardEraserHitsCanvasDefaultMarker(job.from,job.to,job.geometry,job.radius,canvasMarker.size,canvasMarker.outline !== false) : explicitMarker ? whiteboardEraserHitsOrientedExplicitMarker(job.from,job.to,job.geometry,job.radius,explicitMarker.edgeStrokeWidth,explicitMarker.closed,explicitMarker.size,explicitMarker.units,explicitMarker.direction) : job.orientedDefaultEndMarkerStrokeWidth === undefined ? axisMarkerHit : whiteboardEraserHitsOrientedDefaultMarker(job.from,job.to,job.geometry,job.radius,job.orientedDefaultEndMarkerStrokeWidth,job.orientedDefaultEndMarkerOutline === true);
    if (job.strokeMode === 'line-square-dash') {
      if (!job.dash) throw new TypeError('Dashed mode requires dash settings.');
      const first=job.geometry.segments.length===1?job.geometry.segments[0]:undefined;
      const zeroRoute=first?.type==='L' && job.geometry.start.x===first.to.x && job.geometry.start.y===first.to.y;
      const painted=zeroRoute ? whiteboardEraserHitsAxisSquareDashedStroke(job.from,job.to,job.geometry,job.radius,job.strokeRadius??0,job.dash.length,job.dash.gap,job.dash.offset)
        : whiteboardEraserHitsRationalDashedStroke(job.from,job.to,job.geometry,job.radius,job.strokeRadius??0,job.dash.length,job.dash.gap,job.dash.offset,false,true) ?? whiteboardEraserHitsIrrationalDashedStroke(job.from,job.to,job.geometry,job.radius,job.strokeRadius??0,job.dash.length,job.dash.gap,job.dash.offset,false,true);
      hit=whiteboardEraserHitsRoute(job.from,job.to,job.geometry,job.radius)||painted||markerHit;
    } else if (job.strokeMode === 'axis-square-dash') {
      if (!job.dash) throw new TypeError('Dashed mode requires dash settings.');
      const painted=whiteboardEraserHitsAxisSquareDashedStroke(job.from,job.to,job.geometry,job.radius,job.strokeRadius ?? 0,job.dash.length,job.dash.gap,job.dash.offset);
      hit=whiteboardEraserHitsRoute(job.from,job.to,job.geometry,job.radius)||painted||markerHit;
    } else if (job.strokeMode === 'line-pattern-butt' || job.strokeMode === 'line-pattern-round' || job.strokeMode === 'line-pattern-square') {
      if (!job.dashPattern) throw new TypeError('Pattern mode requires dash settings.');
      const painted = whiteboardEraserHitsDiagonalPatternStroke(job.from,job.to,job.geometry,job.radius,job.strokeRadius ?? 0,job.dashPattern.values,job.dashPattern.offset,job.strokeMode === 'line-pattern-round' ? 'round' : job.strokeMode === 'line-pattern-square' ? 'square' : 'butt');
      hit = whiteboardEraserHitsRoute(job.from,job.to,job.geometry,job.radius) || painted || markerHit;
    } else if (job.strokeMode === 'axis-pattern-butt' || job.strokeMode === 'axis-pattern-round' || job.strokeMode === 'axis-pattern-square') {
      if (!job.dashPattern) throw new TypeError('Pattern mode requires dash settings.');
      const painted = whiteboardEraserHitsAxisPatternStroke(job.from,job.to,job.geometry,job.radius,job.strokeRadius ?? 0,job.dashPattern.values,job.dashPattern.offset,job.strokeMode === 'axis-pattern-round' ? 'round' : job.strokeMode === 'axis-pattern-square' ? 'square' : 'butt');
      hit = whiteboardEraserHitsRoute(job.from,job.to,job.geometry,job.radius) || painted || markerHit;
    } else if (job.strokeMode === 'axis-round-dash') {
      if (!job.dash) throw new TypeError('Dashed mode requires dash settings.');
      const painted = whiteboardEraserHitsAxisRoundDashedStroke(job.from,job.to,job.geometry,job.radius,job.strokeRadius ?? 0,job.dash.length,job.dash.gap,job.dash.offset);
      hit = whiteboardEraserHitsRoute(job.from,job.to,job.geometry,job.radius) || painted || markerHit;
    } else if (job.strokeMode === 'rational-dash' || job.strokeMode === 'rational-round-dash') {
      if (!job.dash) throw new TypeError('Dashed mode requires dash settings.');
      const first = job.geometry.segments.length === 1 ? job.geometry.segments[0] : undefined;
      const zeroRoute = first?.type === 'L' && job.geometry.start.x === first.to.x && job.geometry.start.y === first.to.y;
      const painted = job.strokeMode === 'rational-round-dash' && zeroRoute
        ? whiteboardEraserHitsAxisRoundDashedStroke(job.from,job.to,job.geometry,job.radius,job.strokeRadius ?? 0,job.dash.length,job.dash.gap,job.dash.offset)
        : whiteboardEraserHitsRationalDashedStroke(job.from,job.to,job.geometry,job.radius,job.strokeRadius ?? 0,job.dash.length,job.dash.gap,job.dash.offset,job.strokeMode === 'rational-round-dash') ?? whiteboardEraserHitsIrrationalDashedStroke(job.from,job.to,job.geometry,job.radius,job.strokeRadius ?? 0,job.dash.length,job.dash.gap,job.dash.offset,job.strokeMode === 'rational-round-dash');
      hit = whiteboardEraserHitsRoute(job.from,job.to,job.geometry,job.radius) || painted === true || markerHit;
    } else if (job.strokeMode === 'axis-dash') {
      if (!job.dash) throw new TypeError('Dashed mode requires dash settings.');
      const painted = whiteboardEraserHitsAxisDashedStroke(job.from,job.to,job.geometry,job.radius,job.strokeRadius ?? 0,job.dash.length,job.dash.gap,job.dash.offset);
      hit = whiteboardEraserHitsRoute(job.from,job.to,job.geometry,job.radius) || painted || markerHit;
    } else if (job.strokeMode === 'axis-dash-point') {
      if (!job.dash || job.from.x !== job.to.x || job.from.y !== job.to.y) throw new TypeError('Dashed point mode requires a point brush and dash settings.');
      const painted = whiteboardPointHitsAxisDashedStroke(job.from,job.geometry,job.radius,job.strokeRadius ?? 0,job.dash.length,job.dash.gap,job.dash.offset);
      hit = whiteboardEraserHitsRoute(job.from,job.to,job.geometry,job.radius) || painted || markerHit;
    } else if (job.strokeMode === 'axis-butt') {
      // Validate the paint geometry even if the centerline is already hit.
      const strokeHit = whiteboardEraserHitsAxisButtStroke(job.from,job.to,job.geometry,job.radius,job.strokeRadius ?? 0);
      hit = whiteboardEraserHitsRoute(job.from,job.to,job.geometry,job.radius) || strokeHit || markerHit;
    } else hit = whiteboardEraserHitsRoute(job.from,job.to,job.geometry,job.radius,job.strokeRadius) || markerHit;
  } else hit = whiteboardEraserHitsFilledEllipse(job.from, job.to, job.ellipse, job.radius);
  worker.postMessage({ hit });
});

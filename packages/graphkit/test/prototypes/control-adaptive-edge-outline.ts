import type { RouteGeometry, Point } from '../../src/routing/index.js';
import { createWorkflowStraightEdgeOccluder, type WorkflowExternalControlOccluder, type WorkflowUnresolvedControlOccluder } from '../../src/control-external-occluder.js';

export type WorkflowAdaptiveEdgeOutline =
  | { status:'approximate'; occluders:WorkflowExternalControlOccluder[]; maxDeviationScreen:number; numericGuardScreen:number }
  | { status:'unresolved'; occluder:WorkflowUnresolvedControlOccluder };

/**
 * Approximate a single straight, quadratic or cubic butt-capped stroke with filled
 * segment strips. Screen error is measured using the caller's uniform flow-to-screen
 * scale. In exact arithmetic, for a piece whose derivative-control vectors are all
 * forward relative to its chord, the curve lies in the control hull and its normals
 * lie in their angular cone. The normal strip and chord strip are within
 * `hullDistance + strokeRadius * maxNormalDifference` in both directions.
 *
 * This is an approximation, never an exact native hit outline. The numeric guard
 * rejects poorly conditioned coordinates but is not a machine-verified error bound.
 * Multi-segment joins, dashes, nonuniform transforms and singular tangents require
 * other geometry and return unresolved. The host decides whether an approximation
 * is acceptable; do not silently substitute it for exact hit semantics.
 */
export function approximateWorkflowEdgeStroke(options: { id:string; zIndex:number; geometry:RouteGeometry; strokeWidth:number; screenScale:number; toleranceScreen:number; linecap?:'butt'|'round'|'square' }): WorkflowAdaptiveEdgeOutline {
  const fail = (reason:string):WorkflowAdaptiveEdgeOutline => ({status:'unresolved',occluder:{id:options.id,kind:'edge',zIndex:options.zIndex,unresolvedReason:reason}});
  if (!options.id || !Number.isFinite(options.zIndex) || !Number.isFinite(options.strokeWidth) || options.strokeWidth <= 0 || !Number.isFinite(options.screenScale) || options.screenScale <= 0 || !Number.isFinite(options.toleranceScreen) || options.toleranceScreen <= 0) throw new TypeError('Invalid adaptive edge options.');
  if (options.linecap && options.linecap !== 'butt') return fail('Only butt-capped strokes are supported.');
  if (!options.geometry?.start || !Array.isArray(options.geometry.segments) || options.geometry.segments.length !== 1) return fail('Exact join handling requires one route segment.');
  const segment=options.geometry.segments[0]!;
  const points:Point[] = segment.type === 'L' ? [options.geometry.start,segment.to] : segment.type === 'Q' ? [options.geometry.start,segment.control,segment.to] : segment.type === 'C' ? [options.geometry.start,segment.control1,segment.control2,segment.to] : [];
  if (!points.length || points.some(point => !Number.isFinite(point?.x) || !Number.isFinite(point?.y))) return fail('Invalid or unsupported route geometry.');
  const magnitude = Math.max(1, options.strokeWidth, ...points.flatMap(point => [Math.abs(point.x),Math.abs(point.y)]));
  const numericGuardScreen = magnitude * Number.EPSILON * 128 * options.screenScale;
  if (!Number.isFinite(numericGuardScreen) || numericGuardScreen >= options.toleranceScreen) return fail('Coordinate precision is insufficient for the requested screen tolerance.');
  if (segment.type === 'L') { const occluder=createWorkflowStraightEdgeOccluder(options.id,options.zIndex,points[0]!,points[1]!,options.strokeWidth); return occluder ? {status:'approximate',occluders:[occluder],maxDeviationScreen:numericGuardScreen,numericGuardScreen} : fail('Degenerate straight stroke.'); }
  const target = (options.toleranceScreen - numericGuardScreen) / options.screenScale;
  if (!Number.isFinite(target) || target <= 0) return fail('Screen tolerance is not representable in flow coordinates.');
  type Piece={points:Point[]; t0:number; t1:number}; const pending:Piece[]=[{points:points.map(p=>({...p})),t0:0,t1:1}];
  const occluders:WorkflowExternalControlOccluder[]=[]; const strips: { shape:WorkflowExternalControlOccluder; start:Point; end:Point }[]=[]; let maxError=0; let previous:WorkflowExternalControlOccluder | undefined;
  const halfway=(a:Point,b:Point):Point=>({x:a.x/2+b.x/2,y:a.y/2+b.y/2});
  while (pending.length) {
    const piece=pending.pop()!, start=piece.points[0]!, end=piece.points.at(-1)!;
    const dx=end.x-start.x,dy=end.y-start.y,length=Math.hypot(dx,dy); let flatness=0,minCos=1, forward=length>0 && Number.isFinite(length);
    if (forward) {
      for (const point of piece.points) flatness=Math.max(flatness,Math.abs((point.x-start.x)*(dy/length)-(point.y-start.y)*(dx/length)));
      for (let i=1;i<piece.points.length;i++) {
        const a=piece.points[i-1]!,b=piece.points[i]!,vx=b.x-a.x,vy=b.y-a.y,vl=Math.hypot(vx,vy);
        if (!Number.isFinite(vl) || vl <= numericGuardScreen/options.screenScale/128) return fail('Singular or numerically ambiguous curve tangent.');
        const cosine=(vx/vl)*(dx/length)+(vy/vl)*(dy/length);
        if (!Number.isFinite(cosine) || cosine <= 0) { forward=false; break; }
        minCos=Math.min(minCos,Math.max(-1,Math.min(1,cosine)));
      }
    }
    const bound=flatness + options.strokeWidth/2*Math.sqrt(Math.max(0,2*(1-minCos)));
    if (forward && Number.isFinite(bound) && bound <= target * .75) {
      const outline=createWorkflowStraightEdgeOccluder(JSON.stringify([options.id,occluders.length]),options.zIndex,start,end,options.strokeWidth);
      if (!outline) return fail('Degenerate stroke subdivision.');
      if (previous) {
        // Adjacent butt strips leave triangular cracks at bends; fill each side
        // around the shared curve point without changing the original endpoint caps.
        for (const polygon of [[start, previous.polygon[1]!, outline.polygon[0]!], [start, previous.polygon[2]!, outline.polygon[3]!]]) {
          occluders.push({id:JSON.stringify([options.id,occluders.length]),kind:'edge',zIndex:options.zIndex,polygon});
        }
      }
      outline.id=JSON.stringify([options.id,occluders.length]); occluders.push(outline);strips.push({shape:outline,start,end});previous=outline;maxError=Math.max(maxError,bound);continue;
    }
    const middle=piece.t0/2+piece.t1/2;
    if (middle === piece.t0 || middle === piece.t1) return fail('Floating-point subdivision no longer converges.');
    const levels:Point[][]=[piece.points];
    while (levels.at(-1)!.length>1) {const previous=levels.at(-1)!;const next:Point[]=[];for(let i=1;i<previous.length;i++)next.push(halfway(previous[i-1]!,previous[i]!));levels.push(next);}
    if (levels.some(level=>level.some(point=>!Number.isFinite(point.x)||!Number.isFinite(point.y)))) return fail('Subdivision exceeds the supported numeric range.');
    const left=levels.map(level=>level[0]!), right=levels.map(level=>level.at(-1)!).reverse();
    if (left.every((point,i)=>point.x===piece.points[i]!.x && point.y===piece.points[i]!.y) || right.every((point,i)=>point.x===piece.points[i]!.x && point.y===piece.points[i]!.y)) return fail('Floating-point geometry no longer changes during subdivision.');
    pending.push({points:right,t0:middle,t1:piece.t1},{points:left,t0:piece.t0,t1:middle});
  }
  // Adjacent independent clip holes must overlap: otherwise exact shared
  // boundaries can remain clickable even in the middle of the native stroke.
  // Preserve the native butt caps at the two actual endpoints.
  const overlap = strips.length > 1 ? target * .25 : 0;
  for (const [i, strip] of strips.entries()) {
    const dx=strip.end.x-strip.start.x,dy=strip.end.y-strip.start.y,length=Math.hypot(dx,dy),ux=dx/length,uy=dy/length;
    const polygon=strip.shape.polygon as Point[];
    if (i > 0) for (const index of [0,3]) { polygon[index]!.x-=ux*overlap; polygon[index]!.y-=uy*overlap; }
    if (i + 1 < strips.length) for (const index of [1,2]) { polygon[index]!.x+=ux*overlap; polygon[index]!.y+=uy*overlap; }
  }
  return {status:'approximate',occluders,maxDeviationScreen:(maxError+overlap)*options.screenScale+numericGuardScreen,numericGuardScreen};
}

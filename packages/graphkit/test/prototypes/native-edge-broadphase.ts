import { createWorkflowControlOccluderIndex } from '../../src/control-occluder-index.js';
import type { Point, RouteGeometry } from '../../src/routing/index.js';

export interface WorkflowNativeEdgeCandidate {
  id: string;
  geometry: RouteGeometry;
  strokeWidth: number;
  /** SVG miter limit; defaults to 4. Used only for conservative candidate bounds. */
  miterLimit?: number;
  /** Affine transform from route coordinates to flow coordinates. */
  transform?: { a:number; b:number; c:number; d:number; e:number; f:number };
  /** For non-scaling SVG strokes, screen pixels per flow unit. */
  nonScalingScreenScale?: number;
}

/**
 * Conservative broad phase only. No box returned here replaces native SVG hit
 * testing. Bézier curves lie within their control-point hull; the stroke envelope
 * is conservatively expanded for caps, joins and affine transforms. Callers must
 * separately index other native hit targets such as interactive labels/markers and
 * explicitly report unsupported or unknown renderer geometry.
 */
export function createWorkflowNativeEdgeBroadPhase(edges: readonly WorkflowNativeEdgeCandidate[]) {
  const boxes = edges.map(edge => {
    if (!edge?.id || !edge.geometry?.start || !Array.isArray(edge.geometry.segments) || !Number.isFinite(edge.strokeWidth) || edge.strokeWidth < 0 || (edge.miterLimit !== undefined && (!Number.isFinite(edge.miterLimit) || edge.miterLimit < 1)) || (edge.nonScalingScreenScale !== undefined && (!Number.isFinite(edge.nonScalingScreenScale) || edge.nonScalingScreenScale <= 0))) throw new TypeError('Invalid edge hit geometry.');
    const matrix=edge.transform ?? {a:1,b:0,c:0,d:1,e:0,f:0};if (![matrix.a,matrix.b,matrix.c,matrix.d,matrix.e,matrix.f].every(Number.isFinite)) throw new TypeError('Invalid edge transform.');
    const points:Point[]=[edge.geometry.start];
    for (const segment of edge.geometry.segments) {
      if (segment.type === 'Q') points.push(segment.control);
      else if (segment.type === 'C') points.push(segment.control1,segment.control2);
      else if (segment.type !== 'L') throw new TypeError('Unsupported edge hit segment.');
      points.push(segment.to);
    }
    let left=Infinity, top=Infinity, right=-Infinity, bottom=-Infinity;
    for (const point of points) {
      if (!Number.isFinite(point?.x) || !Number.isFinite(point?.y)) throw new TypeError('Invalid edge hit coordinate.');
      const x=matrix.a*point.x+matrix.c*point.y+matrix.e,y=matrix.b*point.x+matrix.d*point.y+matrix.f;
      if (!Number.isFinite(x)||!Number.isFinite(y)) throw new RangeError('Transformed edge bounds exceed supported coordinates.');
      left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x);bottom=Math.max(bottom,y);
    }
    const transformScale = edge.nonScalingScreenScale === undefined ? Math.hypot(matrix.a,matrix.b,matrix.c,matrix.d) : 1/edge.nonScalingScreenScale;
    const pad = edge.strokeWidth/2*Math.max(Math.SQRT2,edge.miterLimit ?? 4)*transformScale;
    if (!Number.isFinite(pad) || ![left-pad,top-pad,right+pad,bottom+pad].every(Number.isFinite)) throw new RangeError('Edge hit bounds exceed supported coordinates.');
    return {id:edge.id,x:left-pad,y:top-pad,width:right-left+2*pad,height:bottom-top+2*pad};
  });
  const index=createWorkflowControlOccluderIndex(boxes);
  const byId=new Map(boxes.map(box => [box.id,box]));
  return { query(bounds: {x:number;y:number;width:number;height:number}): string[] { return index.query(bounds); }, getBounds(id:string) { const box=byId.get(id); return box ? {...box} : undefined; } };
}

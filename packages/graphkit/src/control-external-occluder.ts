export interface WorkflowControlHitPoint { x: number; y: number }
/** A single, filled native hit region in absolute flow coordinates. */
export interface WorkflowExternalControlOccluder { id: string; kind: 'edge' | 'overlay'; zIndex: number; polygon: readonly WorkflowControlHitPoint[] }
export type WorkflowControlHitPathCommand =
  | { type: 'M' | 'L'; x: number; y: number }
  | { type: 'Q'; cx: number; cy: number; x: number; y: number }
  | { type: 'C'; c1x: number; c1y: number; c2x: number; c2y: number; x: number; y: number }
  | { type: 'A'; rx: number; ry: number; rotation: number; largeArc: boolean; sweep: boolean; x: number; y: number }
  | { type: 'Z' };
/** Host-provided exact, simple closed filled hit outline and a containing flow-coordinate box.
 * Supply disjoint components as separate occluders; self-intersections or holes need
 * prior decomposition so even-odd clipping matches the host's native hit region. */
export interface WorkflowExternalPathOccluder { id: string; kind: 'edge' | 'overlay'; zIndex: number; bounds: { x: number; y: number; width: number; height: number }; path: readonly WorkflowControlHitPathCommand[] }
/** A host explicitly reports geometry that cannot be represented without guessing. */
export interface WorkflowUnresolvedControlOccluder { id: string; kind: 'edge' | 'overlay'; zIndex: number; unresolvedReason: string }
export type WorkflowControlExternalOccluder = WorkflowExternalControlOccluder | WorkflowExternalPathOccluder | WorkflowUnresolvedControlOccluder;

/** Serialize trusted structured path commands after translating absolute flow coordinates. */
export function serializeWorkflowControlHitPath(commands: readonly WorkflowControlHitPathCommand[], offset: WorkflowControlHitPoint): string {
  if (!Array.isArray(commands) || commands.length < 3 || commands[0]?.type !== 'M' || commands.at(-1)?.type !== 'Z' || !Number.isFinite(offset.x) || !Number.isFinite(offset.y)) throw new TypeError('Invalid closed hit path.');
  const number = (value: number) => { if (!Number.isFinite(value)) throw new TypeError('Invalid hit path coordinate.'); return String(value); };
  const x = (value: number) => number(value - offset.x), y = (value: number) => number(value - offset.y);
  return commands.map(command => {
    if (command.type === 'M' || command.type === 'L') return `${command.type}${x(command.x)},${y(command.y)}`;
    if (command.type === 'Q') return `Q${x(command.cx)},${y(command.cy)} ${x(command.x)},${y(command.y)}`;
    if (command.type === 'C') return `C${x(command.c1x)},${y(command.c1y)} ${x(command.c2x)},${y(command.c2y)} ${x(command.x)},${y(command.y)}`;
    if (command.type === 'A') { if (command.rx < 0 || command.ry < 0 || typeof command.largeArc !== 'boolean' || typeof command.sweep !== 'boolean') throw new TypeError('Invalid hit path arc.'); return `A${number(command.rx)},${number(command.ry)} ${number(command.rotation)} ${Number(command.largeArc)} ${Number(command.sweep)} ${x(command.x)},${y(command.y)}`; }
    if (command.type === 'Z') return 'Z';
    throw new TypeError('Invalid hit path command.');
  }).join(' ');
}

/** Exact hit outline for one straight SVG path segment with a butt cap and uniform stroke width. */
export function createWorkflowStraightEdgeOccluder(id: string, zIndex: number, from: WorkflowControlHitPoint, to: WorkflowControlHitPoint, strokeWidth: number): WorkflowExternalControlOccluder | null {
  if (!id || ![zIndex, from?.x, from?.y, to?.x, to?.y, strokeWidth].every(Number.isFinite) || strokeWidth < 0) throw new TypeError('Invalid edge hit segment.');
  const dx = to.x - from.x, dy = to.y - from.y, length = Math.hypot(dx, dy);
  if (!Number.isFinite(length)) throw new RangeError('Edge hit segment exceeds the supported range.');
  if (!length || !strokeWidth) return null;
  const nx = -dy / length * strokeWidth / 2, ny = dx / length * strokeWidth / 2;
  const polygon = [{x:from.x+nx,y:from.y+ny},{x:to.x+nx,y:to.y+ny},{x:to.x-nx,y:to.y-ny},{x:from.x-nx,y:from.y-ny}];
  if (polygon.some(point => !Number.isFinite(point.x) || !Number.isFinite(point.y))) throw new RangeError('Edge hit outline exceeds the supported range.');
  return {id, kind:'edge', zIndex, polygon};
}

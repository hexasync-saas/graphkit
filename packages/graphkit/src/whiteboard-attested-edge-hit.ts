import type { WhiteboardPoint } from './whiteboard-geometry.js';
import { dyadicIntegers } from './whiteboard-exact-arithmetic.js';

export class WhiteboardEdgePaintUnresolvedError extends Error {
  constructor() { super('The rendered edge paint could not be determined.'); this.name='WhiteboardEdgePaintUnresolvedError'; }
}
/** Host-attested graph-space envelope encloses the complete native edge paint, including markers. */
export interface WhiteboardEdgePaintEnvelope { left:number; top:number; right:number; bottom:number }
/** Version must change whenever effective geometry, paint, envelope, CSS or viewport assumptions change. */
export interface WhiteboardEdgePaintAttestation<Paint> { version:unknown; envelope?:Readonly<WhiteboardEdgePaintEnvelope>; paint?:Paint }
export interface WhiteboardAttestedEdgeHitOptions<Edge,Paint> {
  version(edge:Readonly<Edge>):unknown;
  /** Return null when the host cannot attest its effective geometry and paint. */
  capture(edge:Readonly<Edge>):Readonly<WhiteboardEdgePaintAttestation<Paint>>|null;
  /** Optional positive-only native check. False does not prove a miss. */
  nativePositive?(edge:Readonly<Edge>,from:Readonly<WhiteboardPoint>,to:Readonly<WhiteboardPoint>,radius:number):boolean;
  /** Host baseline, e.g. centerline and markers, whose own semantics are authoritative. */
  baseline(edge:Readonly<Edge>,from:Readonly<WhiteboardPoint>,to:Readonly<WhiteboardPoint>,radius:number,signal:AbortSignal):Promise<boolean>;
  /** Unexpected callback failures after abort are reported here. */
  onLateError?(error:unknown):void;
  /** Runs only on paint the host explicitly attests, e.g. a cancellable worker job. */
  paint(edge:Readonly<Edge>,paint:Readonly<Paint>,from:Readonly<WhiteboardPoint>,to:Readonly<WhiteboardPoint>,radius:number,signal:AbortSignal):Promise<boolean>;
}

/** Adapt explicit host evidence to the existing asynchronous edge erase seam. */
export function createWhiteboardAttestedEdgeHit<Edge,Paint>(options:WhiteboardAttestedEdgeHitOptions<Edge,Paint>) {
 return async (edge:Readonly<Edge>,from:Readonly<WhiteboardPoint>,to:Readonly<WhiteboardPoint>,radius:number,signal:AbortSignal):Promise<boolean>=>{
  const start={x:from.x,y:from.y},end={x:to.x,y:to.y};
  if(![start.x,start.y,end.x,end.y,radius].every(Number.isFinite)||radius<0)throw new TypeError('Invalid edge brush.');
  const cancelled=()=>new DOMException('Edge paint evidence is stale or cancelled.','AbortError');
  if(signal.aborted)throw cancelled();
  const version=options.version(edge);if(signal.aborted)throw cancelled();
  const captured=options.capture(edge);
  // Copy the numeric envelope before awaiting; the host owns immutable paint snapshots.
  const evidence=captured?{version:captured.version,envelope:captured.envelope?{...captured.envelope}:undefined,paint:captured.paint}:null;
  const awaitPhase=(work:Promise<boolean>):Promise<boolean>=>new Promise((resolve,reject)=>{
   let settled=false,aborted=false;
   const abort=()=>{if(settled)return;settled=true;aborted=true;signal.removeEventListener('abort',abort);reject(cancelled());};
   signal.addEventListener('abort',abort,{once:true});if(signal.aborted)abort();
   Promise.resolve(work).then(value=>{if(settled)return;settled=true;signal.removeEventListener('abort',abort);resolve(value);},error=>{
    if(settled){if(aborted && !(error instanceof Error && error.name==='AbortError')){if(options.onLateError){try{options.onLateError(error);}catch(notification){queueMicrotask(()=>{throw new AggregateError([error,notification],'Late edge error reporting failed.');});}}else queueMicrotask(()=>{throw error;});}return;}
    settled=true;signal.removeEventListener('abort',abort);reject(error);
   });
  });
  const current=()=>{if(signal.aborted)return false;const latest=options.version(edge);return !signal.aborted && Object.is(latest,version);};
  const check=()=>{if(!current())throw cancelled();};
  check();
  if(evidence && !Object.is(evidence.version,version))throw cancelled();
  const native=options.nativePositive?.(edge,{...start},{...end},radius)??false;
  if(typeof native!=='boolean')throw new TypeError('Native edge check must return a boolean.');
  check();if(native)return true;
  const baseline=await awaitPhase(options.baseline(edge,{...start},{...end},radius,signal));
  check();if(typeof baseline!=='boolean')throw new TypeError('Edge baseline must return a boolean.');if(baseline)return true;
  if(!evidence)throw new WhiteboardEdgePaintUnresolvedError();
  if(evidence.envelope){
   const box=evidence.envelope,values=[start.x,start.y,end.x,end.y,radius,box.left,box.top,box.right,box.bottom];
   if(!values.every(Number.isFinite)||box.left>box.right||box.top>box.bottom)throw new TypeError('Invalid attested edge paint envelope.');
   const [ax,ay,bx,by,r,left,top,right,bottom]=dyadicIntegers(values) as [bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint,bigint];
   if((ax>bx?ax:bx)+r<left || (ax<bx?ax:bx)-r>right || (ay>by?ay:by)+r<top || (ay<by?ay:by)-r>bottom){check();return false;}
  }
  if(evidence.paint===undefined)throw new WhiteboardEdgePaintUnresolvedError();
  const result=await awaitPhase(options.paint(edge,evidence.paint,{...start},{...end},radius,signal));
  check();if(typeof result!=='boolean')throw new TypeError('Edge paint check must return a boolean.');return result;
 };
}

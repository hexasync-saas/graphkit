import { expect, it, vi } from 'vitest';
import { createGraphState } from '../graph-state.js';
import { createWorkflowWhiteboard } from '../whiteboard.js';
import { createWhiteboardAttestedEdgeHit, WhiteboardEdgePaintUnresolvedError } from '../whiteboard-attested-edge-hit.js';
const p=(x:number,y:number)=>({x,y}),edge={id:'e'},envelope={left:100,top:100,right:110,bottom:110};
it('keeps native and centerline positives without paint attestation',async()=>{
 const controller=new AbortController();const native=createWhiteboardAttestedEdgeHit({version:()=>1,capture:()=>null,nativePositive:()=>true,baseline:async()=>false,paint:async()=>false});
 expect(await native(edge,p(0,0),p(0,0),0,controller.signal)).toBe(true);
 const baseline=createWhiteboardAttestedEdgeHit({version:()=>1,capture:()=>null,baseline:async()=>true,paint:async()=>false});
 expect(await baseline(edge,p(0,0),p(0,0),0,controller.signal)).toBe(true);
});
it('rejects unknown paint, uses an attested full envelope for far miss, and delegates a near hit',async()=>{
 const controller=new AbortController(),paint=vi.fn(async()=>true);let snapshot:null|{version:number;envelope:typeof envelope;paint:{id:string}}=null;
 const hit=createWhiteboardAttestedEdgeHit({version:()=>1,capture:()=>snapshot,baseline:async()=>false,paint});
 await expect(hit(edge,p(0,0),p(0,0),0,controller.signal)).rejects.toBeInstanceOf(WhiteboardEdgePaintUnresolvedError);
 snapshot={version:1,envelope,paint:{id:'effective'}};
 expect(await hit(edge,p(0,0),p(0,0),0,controller.signal)).toBe(false);expect(paint).not.toHaveBeenCalled();
 expect(await hit(edge,p(105,105),p(105,105),0,controller.signal)).toBe(true);expect(paint).toHaveBeenCalledOnce();
});
it('rejects stale results and cancellation without committing',async()=>{
 let version=1,resolve!:(x:boolean)=>void;const pending=new Promise<boolean>(r=>{resolve=r});const controller=new AbortController();
 const hit=createWhiteboardAttestedEdgeHit({version:()=>version,capture:()=>({version:1,envelope,paint:{id:'effective'}}),baseline:async()=>false,paint:()=>pending});
 const result=hit(edge,p(105,105),p(105,105),0,controller.signal);await Promise.resolve();version++;resolve(true);await expect(result).rejects.toMatchObject({name:'AbortError'});
 const c=new AbortController();c.abort();await expect(hit(edge,p(0,0),p(0,0),0,c.signal)).rejects.toMatchObject({name:'AbortError'});
});
it('propagates host errors instead of reporting a miss',async()=>{
 const error=Error('native failed'),hit=createWhiteboardAttestedEdgeHit({version:()=>1,capture:()=>null,nativePositive:()=>{throw error},baseline:async()=>false,paint:async()=>false});
 await expect(hit(edge,p(0,0),p(0,0),0,new AbortController().signal)).rejects.toBe(error);
});
it('cancels pending host work and reports unexpected late failures',async()=>{
 let reject!:(error:unknown)=>void;const pending=new Promise<boolean>((_r,j)=>{reject=j}),late=vi.fn(),controller=new AbortController();
 const hit=createWhiteboardAttestedEdgeHit({version:()=>1,capture:()=>null,baseline:()=>pending,paint:async()=>false,onLateError:late});
 const result=hit(edge,p(0,0),p(0,0),0,controller.signal);controller.abort();await expect(result).rejects.toMatchObject({name:'AbortError'});
 const failure=Error('late failure');reject(failure);await Promise.resolve();expect(late).toHaveBeenCalledWith(failure);
});

it('integrates with controlled erasing and never proposes an unresolved hit',async()=>{
 const state=createGraphState({nodes:[{id:'a',label:'A',position:p(0,0)},{id:'b',label:'B',position:p(1,1)}],edges:[{id:'e',source:'a',target:'b'}]},{controlled:{nodes:true,edges:true}}),proposals=vi.fn();state.subscribeProposals(proposals);
 let known=true;const hit=createWhiteboardAttestedEdgeHit({version:()=>1,capture:()=>known?{version:1,envelope:{left:-1,top:-1,right:1,bottom:1},paint:{id:'owned'}}:null,baseline:async()=>false,paint:async()=>true});
 const session=createWorkflowWhiteboard({state,bounds:()=>null,createId:()=>'',request:()=> 'accept',confirmErase:()=>true,eraserRadius:()=>0,graphErase:{confirm:()=>true,edgeIntersectsStrokeAsync:hit}});
 session.setTool('erase');session.begin(p(0,0));expect(await session.end()).toBe('proposed');expect(state.getSnapshot().edges).toHaveLength(1);expect(proposals).toHaveBeenCalledOnce();
 known=false;session.begin(p(0,0));await expect(session.end()).rejects.toBeInstanceOf(WhiteboardEdgePaintUnresolvedError);expect(state.getSnapshot().edges).toHaveLength(1);expect(proposals).toHaveBeenCalledOnce();session.dispose();state.destroy();
});
it('does not accept a positive if the version callback aborts reentrantly',async()=>{
 const controller=new AbortController();let calls=0;
 const hit=createWhiteboardAttestedEdgeHit({version:()=>{if(++calls===3)controller.abort();return 1;},capture:()=>null,nativePositive:()=>true,baseline:async()=>false,paint:async()=>false});
 await expect(hit(edge,p(0,0),p(0,0),0,controller.signal)).rejects.toMatchObject({name:'AbortError'});
});
it('isolates brush snapshots from host callback mutation',async()=>{
 const controller=new AbortController(),seen:number[]=[];
 const hit=createWhiteboardAttestedEdgeHit({version:()=>1,capture:()=>({version:1,envelope:{left:100,top:100,right:110,bottom:110},paint:{id:'x'}}),nativePositive:(_e,from)=>{(from as {x:number}).x=105;return false;},baseline:async(_e,from)=>{seen.push(from.x);(from as {x:number}).x=105;return false;},paint:async()=>{throw Error('far paint should not run');}});
 expect(await hit(edge,p(0,0),p(0,0),0,controller.signal)).toBe(false);expect(seen).toEqual([0]);
});
it('does not capture paint after version callback cancels',async()=>{
 const controller=new AbortController(),capture=vi.fn(()=>null);
 const hit=createWhiteboardAttestedEdgeHit({version:()=>{controller.abort();return 1;},capture,baseline:async()=>false,paint:async()=>false});
 await expect(hit(edge,p(0,0),p(0,0),0,controller.signal)).rejects.toMatchObject({name:'AbortError'});expect(capture).not.toHaveBeenCalled();
});

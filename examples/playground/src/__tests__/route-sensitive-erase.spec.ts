import { expect, it } from 'vitest';
import { createGraphState, createWorkflowWhiteboardSession, type WorkflowCanvas, type RouteGeometry } from '@beehexa/graphkit';
import { bindRouteSensitiveErase } from '../../demo/route-sensitive-erase.js';
const line = (x:number): RouteGeometry => ({start:{x,y:0},segments:[{type:'L',to:{x,y:10}}]});
function setup(controlled = false) {
 const state=createGraphState({nodes:[{id:'a'},{id:'b'}],edges:[{id:'e',source:'a',target:'b'}]},{controlled:{nodes:controlled,edges:controlled}}); let current=line(0);let routeListener:Parameters<WorkflowCanvas['onRoutesChange']>[0]=()=>{};
 const canvas={graphState:state,getEdgeRoute:(id:string)=>id==='e'?{geometry:current}:undefined,onRoutesChange:(cb:typeof routeListener)=>{routeListener=cb;return ()=>{routeListener=()=>{};};}} as unknown as WorkflowCanvas;
 let finish!:()=>void;let signal!:AbortSignal;const pending=new Promise<'cancelled'>(resolve=>{finish=()=>resolve('cancelled');});
 const session=createWorkflowWhiteboardSession({onCommit:(_gesture,s)=>{signal=s;return pending;}});const stop=bindRouteSensitiveErase(canvas,session);
 return {state,session,stop,finish,get signal(){return signal;},routes:(value:number,extra=false)=>{current=line(value);routeListener(new Map([['e',{geometry:current}],...(extra?[['unrelated',{geometry:line(999)}] as const]:[])]) as unknown as Parameters<typeof routeListener>[0]);}};
}
it.each([false,true])('ignores unchanged routes and cancels a pending erase when its route changes (controlled=%s)',async controlled=>{
 const f=setup(controlled);f.session.setTool('erase');f.session.begin({x:0,y:0});const end=f.session.end();f.routes(0,true);expect(f.signal.aborted).toBe(false);f.routes(20);expect(f.signal.aborted).toBe(true);expect(await end).toBe('cancelled');f.finish();f.stop();f.session.dispose();f.state.destroy();
});
it('keeps a replacement gesture started during cancellation',()=>{
 const f=setup();f.session.setTool('erase');let once=false;f.session.subscribe(event=>{if(event.type==='cancel'&&!once){once=true;f.session.begin({x:5,y:5});}});
 f.session.begin({x:0,y:0});f.routes(20);expect(f.session.getState()?.points).toEqual([{x:5,y:5}]);f.routes(20,true);expect(f.session.getState()?.points).toEqual([{x:5,y:5}]);f.stop();f.session.dispose();f.state.destroy();
});
it('does not cancel a successful graph deletion when it causes a route update', async () => {
 const state=createGraphState({nodes:[{id:'a'},{id:'b'}],edges:[{id:'e',source:'a',target:'b'}]});
 let routeListener:Parameters<WorkflowCanvas['onRoutesChange']>[0]=()=>{};
 const canvas={graphState:state,getEdgeRoute:()=>({geometry:line(0)}),onRoutesChange:(callback:typeof routeListener)=>{routeListener=callback;return ()=>{};}} as unknown as WorkflowCanvas;
 const session=createWorkflowWhiteboardSession({onCommit:async()=>{state.removeEdges(['e']);routeListener(new Map());return 'committed' as const;}});
 const events:string[]=[]; session.subscribe(event=>{if(event.type==='end'||event.type==='cancel')events.push(`${event.type}:${event.outcome}`);});
 const stop=bindRouteSensitiveErase(canvas,session);
 try {session.setTool('erase');session.begin({x:0,y:0});expect(await session.end()).toBe('committed');expect(events).toEqual(['end:committed']);}
 finally {stop();session.dispose();state.destroy();}
});

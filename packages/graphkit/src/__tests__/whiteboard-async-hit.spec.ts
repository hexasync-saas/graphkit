import { describe, expect, it, vi } from 'vitest';
import { createGraphState } from '../graph-state.js';
import { createWorkflowWhiteboard } from '../whiteboard.js';
import { bindWhiteboardErasePreview } from '../whiteboard-erase-preview.js';
import { whiteboardEraserHitsRoute } from '../whiteboard-bezier-hit.js';
import { whiteboardEraserHitsAxisButtStroke } from '../whiteboard-axis-butt-hit.js';
import { whiteboardEraserHitsAxisDefaultMarkerFill } from '../whiteboard-axis-marker-fill-hit.js';
import { whiteboardEraserHitsAxisDefaultMarkerOutline } from '../whiteboard-axis-marker-outline-hit.js';
import { whiteboardEraserHitsOrientedDefaultMarker } from '../whiteboard-oriented-marker-hit.js';
import { whiteboardPointHitsAxisDashedStroke } from '../whiteboard-axis-dash-point-hit.js';
import { whiteboardEraserHitsRationalDashedStroke } from '../whiteboard-rational-dash-hit.js';
import { whiteboardEraserHitsIrrationalDashedStroke } from '../whiteboard-irrational-dash-hit.js';
import { whiteboardEraserHitsDiagonalPatternStroke } from '../whiteboard-diagonal-multipattern-hit.js';
import { whiteboardEraserHitsAxisPatternStroke } from '../whiteboard-axis-multipattern-hit.js';
import { whiteboardEraserHitsAxisSquareDashedStroke } from '../whiteboard-axis-square-dash-hit.js';
import { whiteboardEraserHitsAxisRoundDashedStroke } from '../whiteboard-axis-round-dash-hit.js';
import { whiteboardEraserHitsAxisDashedStroke } from '../whiteboard-axis-dash-sweep-hit.js';
import type { WorkflowCanvasNode, WorkflowCanvasEdge } from '../canvas.js';
const deferred = () => { let resolve!: (value: boolean)=>void; const promise = new Promise<boolean>(r=>{resolve=r}); return {promise,resolve}; };
const graph = () => ({nodes:[{id:'a',label:'A',type:'whiteboard-freehand',position:{x:0,y:0},data:{whiteboard:{kind:'freehand',points:[{x:0,y:0}]}}},{id:'b',label:'B',position:{x:10,y:0}}] as WorkflowCanvasNode[],edges:[{id:'e',source:'a',target:'b'}] as WorkflowCanvasEdge[]});
const bounds = () => ({x:0,y:0,width:2,height:2});

describe('asynchronous whiteboard hit tests', () => {
  it.each([false,true])('awaits worker hit and commits or proposes controlled=%s', async controlled => {
    const state=createGraphState(graph(),{controlled:{nodes:controlled,edges:controlled}}); const result=deferred(); const sync=vi.fn(()=>false); let received: AbortSignal | undefined; const confirm=vi.fn(()=>true); const proposals=vi.fn();state.subscribeProposals(proposals);
    const session=createWorkflowWhiteboard({state,bounds,createId:()=>'',request:()=> 'accept',confirmErase:()=>true,annotationIntersectsStroke:sync,annotationIntersectsStrokeAsync:(_n,_a,_b,_r,_rect,signal)=>{received=signal;return result.promise;},graphErase:{confirm}});
    session.setTool('erase');session.begin({x:0,y:0});const end=session.end(); expect(confirm).not.toHaveBeenCalled();result.resolve(true);
    expect(await end).toBe(controlled?'proposed':'committed');expect(sync).not.toHaveBeenCalled();expect(received?.aborted).toBe(false);expect(state.getSnapshot().nodes.some(n=>n.id==='a')).toBe(controlled);if(controlled)expect(proposals).toHaveBeenCalled();session.dispose();state.destroy();
  });
  it.each(['cancel','stale'] as const)('ignores %s while hit is pending',async mode=>{
    const state=createGraphState(graph());const result=deferred();let signal!:AbortSignal;const confirm=vi.fn(()=>true);
    const session=createWorkflowWhiteboard({state,bounds,createId:()=>'',request:()=> 'accept',confirmErase:confirm,annotationIntersectsStrokeAsync:(_n,_a,_b,_r,_rect,s)=>{signal=s;return result.promise;}});
    session.setTool('erase');session.begin({x:0,y:0});const end=session.end();if(mode==='cancel')session.cancel();else state.updateNode('b',{label:'changed'});
    expect(await end).toBe('cancelled');expect(signal.aborted).toBe(true);result.resolve(true);await Promise.resolve();expect(state.getSnapshot().nodes).toHaveLength(2);expect(confirm).not.toHaveBeenCalled();session.dispose();state.destroy();
  });
  it('awaits asynchronous edge hit and preserves synchronous edge callback precedence',async()=>{
    const state=createGraphState(graph());const result=deferred();const sync=vi.fn(()=>false);const confirm=vi.fn(()=>true);
    const session=createWorkflowWhiteboard({state,bounds:()=>null,createId:()=>'',request:()=> 'accept',confirmErase:()=>true,graphErase:{edgeIntersectsStroke:sync,edgeIntersectsStrokeAsync:()=>result.promise,confirm}});
    session.setTool('erase');session.begin({x:0,y:0});const end=session.end();result.resolve(true);expect(await end).toBe('committed');expect(state.getSnapshot().edges).toHaveLength(0);expect(sync).not.toHaveBeenCalled();session.dispose();state.destroy();
  });
  it('uses the same cubic centerline for preview and controlled edge deletion',async()=>{
    const state=createGraphState(graph(),{controlled:{nodes:true,edges:true}});const proposals=vi.fn();state.subscribeProposals(proposals);const changes:string[][]=[];
    const geometry={start:{x:0,y:1},segments:[{type:'C' as const,control1:{x:0,y:-1},control2:{x:2,y:-1},to:{x:2,y:1}}]};
    const hit=async(from:{x:number;y:number},to:{x:number;y:number},radius:number)=>whiteboardEraserHitsRoute(from,to,geometry,radius,0.25);
    const session=createWorkflowWhiteboard({state,bounds:()=>null,createId:()=>'',request:()=> 'accept',confirmErase:()=>true,eraserRadius:()=>0.25,graphErase:{edgeIntersectsStrokeAsync:(_edge,from,to,radius)=>hit(from,to,radius),confirm:()=>true}});
    const preview=bindWhiteboardErasePreview({state,session,radius:()=>0.25,targets:()=>[{id:'e',kind:'edge',intersects:()=>false,intersectsAsync:(from,to,radius)=>hit(from,to,radius)}],onChange:value=>changes.push([...value.edges])});
    session.setTool('erase');session.begin({x:1,y:0});await Promise.resolve();await Promise.resolve();expect(changes.at(-1)).toEqual(['e']);
    expect(await session.end()).toBe('proposed');expect(state.getSnapshot().edges).toHaveLength(1);expect(proposals).toHaveBeenCalled();preview.destroy();session.dispose();state.destroy();
  });
  it('previews a butt-cap stroke hit and proposes controlled deletion without mutating the edge',async()=>{
    const state=createGraphState(graph(),{controlled:{nodes:true,edges:true}});const proposals=vi.fn();state.subscribeProposals(proposals);const changes:string[][]=[];
    const geometry={start:{x:0,y:0},segments:[{type:'L' as const,to:{x:100,y:0}}]};
    const hit=async(from:{x:number;y:number},to:{x:number;y:number},radius:number)=>whiteboardEraserHitsRoute(from,to,geometry,radius)||whiteboardEraserHitsAxisButtStroke(from,to,geometry,radius,1);
    const session=createWorkflowWhiteboard({state,bounds:()=>null,createId:()=>'',request:()=> 'accept',confirmErase:()=>true,eraserRadius:()=>1,graphErase:{edgeIntersectsStrokeAsync:(_edge,from,to,radius)=>hit(from,to,radius),confirm:()=>true}});
    const preview=bindWhiteboardErasePreview({state,session,radius:()=>1,targets:()=>[{id:'e',kind:'edge',intersects:()=>false,intersectsAsync:(from,to,radius)=>hit(from,to,radius)}],onChange:value=>changes.push([...value.edges])});
    session.setTool('erase');session.begin({x:-0.5,y:1.8});await Promise.resolve();await Promise.resolve();expect(changes.at(-1)).toEqual(['e']);
    expect(await session.end()).toBe('proposed');expect(state.getSnapshot().edges).toHaveLength(1);expect(proposals).toHaveBeenCalled();preview.destroy();session.dispose();state.destroy();
  });
  it('previews a marker-fill hit and proposes controlled deletion without mutating the edge',async()=>{
    const state=createGraphState(graph(),{controlled:{nodes:true,edges:true}});const proposals=vi.fn();state.subscribeProposals(proposals);const changes:string[][]=[];
    const geometry={start:{x:0,y:110},segments:[{type:'L' as const,to:{x:220,y:110}}]};
    const hit=async(from:{x:number;y:number},to:{x:number;y:number},radius:number)=>whiteboardEraserHitsAxisDefaultMarkerFill(from,to,geometry,radius,20);
    const session=createWorkflowWhiteboard({state,bounds:()=>null,createId:()=>'',request:()=> 'accept',confirmErase:()=>true,eraserRadius:()=>0,graphErase:{edgeIntersectsStrokeAsync:(_edge,from,to,radius)=>hit(from,to,radius),confirm:()=>true}});
    const preview=bindWhiteboardErasePreview({state,session,radius:()=>0,targets:()=>[{id:'e',kind:'edge',intersects:()=>false,intersectsAsync:(from,to,radius)=>hit(from,to,radius)}],onChange:value=>changes.push([...value.edges])});
    session.setTool('erase');session.begin({x:100,y:70});await Promise.resolve();await Promise.resolve();expect(changes.at(-1)).toEqual(['e']);
    expect(await session.end()).toBe('proposed');expect(state.getSnapshot().edges).toHaveLength(1);expect(proposals).toHaveBeenCalled();preview.destroy();session.dispose();state.destroy();
  });
  it('previews an outline-only marker hit and proposes controlled deletion',async()=>{
    const state=createGraphState(graph(),{controlled:{nodes:true,edges:true}});const proposals=vi.fn();state.subscribeProposals(proposals);const changes:string[][]=[];
    const geometry={start:{x:0,y:110},segments:[{type:'L' as const,to:{x:220,y:110}}]};
    const hit=async(from:{x:number;y:number},to:{x:number;y:number},radius:number)=>whiteboardEraserHitsAxisDefaultMarkerOutline(from,to,geometry,radius,20);
    const session=createWorkflowWhiteboard({state,bounds:()=>null,createId:()=>'',request:()=> 'accept',confirmErase:()=>true,eraserRadius:()=>0,graphErase:{edgeIntersectsStrokeAsync:(_edge,from,to,radius)=>hit(from,to,radius),confirm:()=>true}});
    const preview=bindWhiteboardErasePreview({state,session,radius:()=>0,targets:()=>[{id:'e',kind:'edge',intersects:()=>false,intersectsAsync:(from,to,radius)=>hit(from,to,radius)}],onChange:value=>changes.push([...value.edges])});
    session.setTool('erase');session.begin({x:164,y:68});await Promise.resolve();await Promise.resolve();expect(changes.at(-1)).toEqual(['e']);
    expect(await session.end()).toBe('proposed');expect(state.getSnapshot().edges).toHaveLength(1);expect(proposals).toHaveBeenCalled();preview.destroy();session.dispose();state.destroy();
  });
  it('previews a diagonal marker outline and proposes controlled deletion',async()=>{
    const state=createGraphState(graph(),{controlled:{nodes:true,edges:true}});const proposals=vi.fn();state.subscribeProposals(proposals);const changes:string[][]=[];
    const geometry={start:{x:0,y:0},segments:[{type:'L' as const,to:{x:3,y:4}}]};
    const hit=async(from:{x:number;y:number},to:{x:number;y:number},radius:number)=>whiteboardEraserHitsOrientedDefaultMarker(from,to,geometry,radius,50,true);
    const session=createWorkflowWhiteboard({state,bounds:()=>null,createId:()=>'',request:()=> 'accept',confirmErase:()=>true,eraserRadius:()=>0,graphErase:{edgeIntersectsStrokeAsync:(_edge,from,to,radius)=>hit(from,to,radius),confirm:()=>true}});
    const preview=bindWhiteboardErasePreview({state,session,radius:()=>0,targets:()=>[{id:'e',kind:'edge',intersects:()=>false,intersectsAsync:(from,to,radius)=>hit(from,to,radius)}],onChange:value=>changes.push([...value.edges])});
    session.setTool('erase');session.begin({x:3,y:-171});await Promise.resolve();await Promise.resolve();expect(changes.at(-1)).toEqual(['e']);
    expect(await session.end()).toBe('proposed');expect(state.getSnapshot().edges).toHaveLength(1);expect(proposals).toHaveBeenCalled();preview.destroy();session.dispose();state.destroy();
  });
  it('previews a degenerate-terminal cubic marker and proposes controlled deletion',async()=>{
    const state=createGraphState(graph(),{controlled:{nodes:true,edges:true}});const proposals=vi.fn();state.subscribeProposals(proposals);const changes:string[][]=[];
    const end={x:220,y:110};const geometry={start:{x:0,y:110},segments:[{type:'C' as const,control1:{x:100,y:110},control2:end,to:end}]};
    const hit=async(from:{x:number;y:number},to:{x:number;y:number},radius:number)=>whiteboardEraserHitsOrientedDefaultMarker(from,to,geometry,radius,20,true);
    const session=createWorkflowWhiteboard({state,bounds:()=>null,createId:()=>'',request:()=> 'accept',confirmErase:()=>true,eraserRadius:()=>0,graphErase:{edgeIntersectsStrokeAsync:(_edge,from,to,radius)=>hit(from,to,radius),confirm:()=>true}});
    const preview=bindWhiteboardErasePreview({state,session,radius:()=>0,targets:()=>[{id:'e',kind:'edge',intersects:()=>false,intersectsAsync:(from,to,radius)=>hit(from,to,radius)}],onChange:value=>changes.push([...value.edges])});
    session.setTool('erase');session.begin({x:164,y:68});await Promise.resolve();await Promise.resolve();expect(changes.at(-1)).toEqual(['e']);
    expect(await session.end()).toBe('proposed');expect(state.getSnapshot().edges).toHaveLength(1);expect(proposals).toHaveBeenCalled();preview.destroy();session.dispose();state.destroy();
  });
  it('previews a dashed point-stroke hit and proposes controlled deletion',async()=>{
    const state=createGraphState(graph(),{controlled:{nodes:true,edges:true}});const proposals=vi.fn();state.subscribeProposals(proposals);const changes:string[][]=[];
    const geometry={start:{x:0,y:0},segments:[{type:'L' as const,to:{x:100,y:0}}]};
    const hit=async(from:{x:number;y:number},_to:{x:number;y:number},radius:number)=>whiteboardPointHitsAxisDashedStroke(from,geometry,radius,1,5,4,0);
    const session=createWorkflowWhiteboard({state,bounds:()=>null,createId:()=>'',request:()=> 'accept',confirmErase:()=>true,eraserRadius:()=>1,graphErase:{edgeIntersectsStrokeAsync:(_edge,from,to,radius)=>hit(from,to,radius),confirm:()=>true}});
    const preview=bindWhiteboardErasePreview({state,session,radius:()=>1,targets:()=>[{id:'e',kind:'edge',intersects:()=>false,intersectsAsync:(from,to,radius)=>hit(from,to,radius)}],onChange:value=>changes.push([...value.edges])});
    session.setTool('erase');session.begin({x:2,y:2});await Promise.resolve();await Promise.resolve();expect(changes.at(-1)).toEqual(['e']);
    expect(await session.end()).toBe('proposed');expect(state.getSnapshot().edges).toHaveLength(1);expect(proposals).toHaveBeenCalled();preview.destroy();session.dispose();state.destroy();
  });
  it('previews a swept dashed-stroke hit and proposes controlled deletion',async()=>{
    const state=createGraphState(graph(),{controlled:{nodes:true,edges:true}});const proposals=vi.fn();state.subscribeProposals(proposals);const changes:string[][]=[];
    const geometry={start:{x:0,y:0},segments:[{type:'L' as const,to:{x:100,y:0}}]};
    const hit=async(from:{x:number;y:number},to:{x:number;y:number},radius:number)=>whiteboardEraserHitsAxisDashedStroke(from,to,geometry,radius,1,5,4,0);
    const session=createWorkflowWhiteboard({state,bounds:()=>null,createId:()=>'',request:()=> 'accept',confirmErase:()=>true,eraserRadius:()=>1,graphErase:{edgeIntersectsStrokeAsync:(_edge,from,to,radius)=>hit(from,to,radius),confirm:()=>true}});
    const preview=bindWhiteboardErasePreview({state,session,radius:()=>1,targets:()=>[{id:'e',kind:'edge',intersects:()=>false,intersectsAsync:(from,to,radius)=>hit(from,to,radius)}],onChange:value=>changes.push([...value.edges])});
    session.setTool('erase');session.begin({x:6,y:2});session.move({x:15,y:2});await Promise.resolve();await Promise.resolve();expect(changes.at(-1)).toEqual(['e']);
    expect(await session.end()).toBe('proposed');expect(state.getSnapshot().edges).toHaveLength(1);expect(proposals).toHaveBeenCalled();preview.destroy();session.dispose();state.destroy();
  });
  it('previews a round-capped dashed sweep and proposes controlled deletion',async()=>{
    const state=createGraphState(graph(),{controlled:{nodes:true,edges:true}});const proposals=vi.fn();state.subscribeProposals(proposals);const changes:string[][]=[];
    const geometry={start:{x:0,y:0},segments:[{type:'L' as const,to:{x:100,y:0}}]};
    const hit=async(from:{x:number;y:number},to:{x:number;y:number},radius:number)=>whiteboardEraserHitsAxisRoundDashedStroke(from,to,geometry,radius,1,5,4,0);
    const session=createWorkflowWhiteboard({state,bounds:()=>null,createId:()=>'',request:()=> 'accept',confirmErase:()=>true,eraserRadius:()=>.1,graphErase:{edgeIntersectsStrokeAsync:(_edge,from,to,radius)=>hit(from,to,radius),confirm:()=>true}});
    const preview=bindWhiteboardErasePreview({state,session,radius:()=>.1,targets:()=>[{id:'e',kind:'edge',intersects:()=>false,intersectsAsync:(from,to,radius)=>hit(from,to,radius)}],onChange:value=>changes.push([...value.edges])});
    session.setTool('erase');session.begin({x:7,y:.8});session.move({x:16,y:.8});await Promise.resolve();await Promise.resolve();expect(changes.at(-1)).toEqual(['e']);
    expect(await session.end()).toBe('proposed');expect(state.getSnapshot().edges).toHaveLength(1);expect(proposals).toHaveBeenCalled();preview.destroy();session.dispose();state.destroy();
  });
  it.each([false,true])('proposes a round-capped diagonal hit in controlled state, irrational=%s',async irrational=>{
    const state=createGraphState(graph(),{controlled:{nodes:true,edges:true}});const proposals=vi.fn();state.subscribeProposals(proposals);const changes:string[][]=[];
    const geometry={start:{x:0,y:0},segments:[{type:'L' as const,to:irrational?{x:10,y:10}:{x:60,y:80}}]};
    const hit=async(from:{x:number;y:number},to:{x:number;y:number},radius:number)=>whiteboardEraserHitsRationalDashedStroke(from,to,geometry,radius,1,5,4,0,true)??whiteboardEraserHitsIrrationalDashedStroke(from,to,geometry,radius,1,5,4,0,true);
    const session=createWorkflowWhiteboard({state,bounds:()=>null,createId:()=>'',request:()=> 'accept',confirmErase:()=>true,eraserRadius:()=>.1,graphErase:{edgeIntersectsStrokeAsync:(_edge,from,to,radius)=>hit(from,to,radius),confirm:()=>true}});
    const preview=bindWhiteboardErasePreview({state,session,radius:()=>.1,targets:()=>[{id:'e',kind:'edge',intersects:()=>false,intersectsAsync:(from,to,radius)=>hit(from,to,radius)}],onChange:value=>changes.push([...value.edges])});
    session.setTool('erase');session.begin(irrational?{x:3,y:4}:{x:3.56,y:6.08});session.move(irrational?{x:8,y:9}:{x:8.96,y:13.28});await Promise.resolve();await Promise.resolve();expect(changes.at(-1)).toEqual(['e']);
    expect(await session.end()).toBe('proposed');expect(state.getSnapshot().edges).toHaveLength(1);expect(proposals).toHaveBeenCalled();preview.destroy();session.dispose();state.destroy();
  });
  it('proposes controlled deletion when a sweep crosses a round dot',async()=>{
    const state=createGraphState(graph(),{controlled:{nodes:true,edges:true}});const proposals=vi.fn();state.subscribeProposals(proposals);const changes:string[][]=[];
    const geometry={start:{x:0,y:0},segments:[{type:'L' as const,to:{x:100,y:0}}]};
    const hit=async(from:{x:number;y:number},to:{x:number;y:number},radius:number)=>whiteboardEraserHitsAxisRoundDashedStroke(from,to,geometry,radius,1,0,4,0);
    const session=createWorkflowWhiteboard({state,bounds:()=>null,createId:()=>'',request:()=> 'accept',confirmErase:()=>true,eraserRadius:()=>.1,graphErase:{edgeIntersectsStrokeAsync:(_edge,from,to,radius)=>hit(from,to,radius),confirm:()=>true}});
    const preview=bindWhiteboardErasePreview({state,session,radius:()=>.1,targets:()=>[{id:'e',kind:'edge',intersects:()=>false,intersectsAsync:(from,to,radius)=>hit(from,to,radius)}],onChange:value=>changes.push([...value.edges])});
    session.setTool('erase');session.begin({x:2,y:1.05});session.move({x:6,y:1.05});await Promise.resolve();await Promise.resolve();expect(changes.at(-1)).toEqual(['e']);
    expect(await session.end()).toBe('proposed');expect(state.getSnapshot().edges).toHaveLength(1);expect(proposals).toHaveBeenCalled();preview.destroy();session.dispose();state.destroy();
  });
  it('proposes controlled deletion for an odd multi-pattern sweep',async()=>{
    const state=createGraphState(graph(),{controlled:{nodes:true,edges:true}});const proposals=vi.fn();state.subscribeProposals(proposals);const changes:string[][]=[];
    const geometry={start:{x:0,y:0},segments:[{type:'L' as const,to:{x:100,y:0}}]};
    const hit=async(from:{x:number;y:number},to:{x:number;y:number},radius:number)=>whiteboardEraserHitsAxisPatternStroke(from,to,geometry,radius,1,[5,3,2],0,'butt');
    const session=createWorkflowWhiteboard({state,bounds:()=>null,createId:()=>'',request:()=> 'accept',confirmErase:()=>true,eraserRadius:()=>.1,graphErase:{edgeIntersectsStrokeAsync:(_edge,from,to,radius)=>hit(from,to,radius),confirm:()=>true}});
    const preview=bindWhiteboardErasePreview({state,session,radius:()=>.1,targets:()=>[{id:'e',kind:'edge',intersects:()=>false,intersectsAsync:(from,to,radius)=>hit(from,to,radius)}],onChange:value=>changes.push([...value.edges])});
    session.setTool('erase');session.begin({x:12.5,y:1.05});session.move({x:32.5,y:1.05});await Promise.resolve();await Promise.resolve();expect(changes.at(-1)).toEqual(['e']);
    expect(await session.end()).toBe('proposed');expect(state.getSnapshot().edges).toHaveLength(1);expect(proposals).toHaveBeenCalled();preview.destroy();session.dispose();state.destroy();
  });
  it.each([false,true])('proposes diagonal multi-pattern controlled hit, irrational=%s',async irrational=>{
    const state=createGraphState(graph(),{controlled:{nodes:true,edges:true}});const proposals=vi.fn();state.subscribeProposals(proposals);const changes:string[][]=[];
    const geometry={start:{x:0,y:0},segments:[{type:'L' as const,to:irrational?{x:10,y:10}:{x:60,y:80}}]};
    const hit=async(from:{x:number;y:number},to:{x:number;y:number},radius:number)=>whiteboardEraserHitsDiagonalPatternStroke(from,to,geometry,radius,1,[5,3,2],0,'round');
    const session=createWorkflowWhiteboard({state,bounds:()=>null,createId:()=>'',request:()=> 'accept',confirmErase:()=>true,eraserRadius:()=>.1,graphErase:{edgeIntersectsStrokeAsync:(_edge,from,to,radius)=>hit(from,to,radius),confirm:()=>true}});
    const preview=bindWhiteboardErasePreview({state,session,radius:()=>.1,targets:()=>[{id:'e',kind:'edge',intersects:()=>false,intersectsAsync:(from,to,radius)=>hit(from,to,radius)}],onChange:value=>changes.push([...value.edges])});
    session.setTool('erase');session.begin(irrational?{x:3,y:4}:{x:3.56,y:6.08});session.move(irrational?{x:8,y:9}:{x:8.96,y:13.28});await Promise.resolve();await Promise.resolve();expect(changes.at(-1)).toEqual(['e']);
    expect(await session.end()).toBe('proposed');expect(state.getSnapshot().edges).toHaveLength(1);expect(proposals).toHaveBeenCalled();preview.destroy();session.dispose();state.destroy();
  });
  it('proposes a controlled square-capped dash sweep',async()=>{
    const state=createGraphState(graph(),{controlled:{nodes:true,edges:true}});const proposals=vi.fn();state.subscribeProposals(proposals);const changes:string[][]=[];
    const geometry={start:{x:0,y:0},segments:[{type:'L' as const,to:{x:100,y:0}}]};
    const hit=async(from:{x:number;y:number},to:{x:number;y:number},radius:number)=>whiteboardEraserHitsAxisSquareDashedStroke(from,to,geometry,radius,1,5,4,0);
    const session=createWorkflowWhiteboard({state,bounds:()=>null,createId:()=>'',request:()=> 'accept',confirmErase:()=>true,eraserRadius:()=>0,graphErase:{edgeIntersectsStrokeAsync:(_edge,from,to,radius)=>hit(from,to,radius),confirm:()=>true}});
    const preview=bindWhiteboardErasePreview({state,session,radius:()=>0,targets:()=>[{id:'e',kind:'edge',intersects:()=>false,intersectsAsync:(from,to,radius)=>hit(from,to,radius)}],onChange:value=>changes.push([...value.edges])});
    session.setTool('erase');session.begin({x:7,y:1});session.move({x:16,y:1});await Promise.resolve();await Promise.resolve();expect(changes.at(-1)).toEqual(['e']);
    expect(await session.end()).toBe('proposed');expect(state.getSnapshot().edges).toHaveLength(1);expect(proposals).toHaveBeenCalled();preview.destroy();session.dispose();state.destroy();
  });
  it.each([false,true])('proposes a controlled square-cap diagonal sweep, irrational=%s',async irrational=>{
    const state=createGraphState(graph(),{controlled:{nodes:true,edges:true}});const proposals=vi.fn();state.subscribeProposals(proposals);const changes:string[][]=[];
    const geometry={start:{x:0,y:0},segments:[{type:'L' as const,to:irrational?{x:10,y:10}:{x:60,y:80}}]};
    const hit=async(from:{x:number;y:number},to:{x:number;y:number},radius:number)=>whiteboardEraserHitsRationalDashedStroke(from,to,geometry,radius,1,5,4,0,false,true)??whiteboardEraserHitsIrrationalDashedStroke(from,to,geometry,radius,1,5,4,0,false,true);
    const session=createWorkflowWhiteboard({state,bounds:()=>null,createId:()=>'',request:()=> 'accept',confirmErase:()=>true,eraserRadius:()=>.1,graphErase:{edgeIntersectsStrokeAsync:(_edge,from,to,radius)=>hit(from,to,radius),confirm:()=>true}});
    const preview=bindWhiteboardErasePreview({state,session,radius:()=>.1,targets:()=>[{id:'e',kind:'edge',intersects:()=>false,intersectsAsync:(from,to,radius)=>hit(from,to,radius)}],onChange:value=>changes.push([...value.edges])});
    session.setTool('erase');session.begin(irrational?{x:3,y:4}:{x:3.56,y:6.08});session.move(irrational?{x:8,y:9}:{x:8.96,y:13.28});await Promise.resolve();await Promise.resolve();expect(changes.at(-1)).toEqual(['e']);
    expect(await session.end()).toBe('proposed');expect(state.getSnapshot().edges).toHaveLength(1);expect(proposals).toHaveBeenCalled();preview.destroy();session.dispose();state.destroy();
  });
  it('proposes controlled deletion for a square-cap multi-pattern sweep',async()=>{
    const state=createGraphState(graph(),{controlled:{nodes:true,edges:true}});const proposals=vi.fn();state.subscribeProposals(proposals);const changes:string[][]=[];
    const geometry={start:{x:0,y:0},segments:[{type:'L' as const,to:{x:100,y:0}}]};
    const hit=async(from:{x:number;y:number},to:{x:number;y:number},radius:number)=>whiteboardEraserHitsAxisPatternStroke(from,to,geometry,radius,1,[5,3,2],0,'square');
    const session=createWorkflowWhiteboard({state,bounds:()=>null,createId:()=>'',request:()=> 'accept',confirmErase:()=>true,eraserRadius:()=>.1,graphErase:{edgeIntersectsStrokeAsync:(_edge,from,to,radius)=>hit(from,to,radius),confirm:()=>true}});
    const preview=bindWhiteboardErasePreview({state,session,radius:()=>.1,targets:()=>[{id:'e',kind:'edge',intersects:()=>false,intersectsAsync:(from,to,radius)=>hit(from,to,radius)}],onChange:value=>changes.push([...value.edges])});
    session.setTool('erase');session.begin({x:12.5,y:1.05});session.move({x:32.5,y:1.05});await Promise.resolve();await Promise.resolve();expect(changes.at(-1)).toEqual(['e']);
    expect(await session.end()).toBe('proposed');expect(state.getSnapshot().edges).toHaveLength(1);expect(proposals).toHaveBeenCalled();preview.destroy();session.dispose();state.destroy();
  });
  it('merges out-of-order preview segments and aborts on destroy',async()=>{
    const state=createGraphState(graph());const pending: ReturnType<typeof deferred>[]=[];const signals:AbortSignal[]=[];const changes:string[][]=[];
    const session=createWorkflowWhiteboard({state,bounds,createId:()=>'',request:()=> 'reject',confirmErase:()=>true});
    const preview=bindWhiteboardErasePreview({state,session,radius:()=>1,targets:()=>[{id:'a',kind:'node',intersects:()=>false,intersectsAsync:(_a,_b,_r,signal)=>{signals.push(signal);const d=deferred();pending.push(d);return d.promise;}}],onChange:value=>changes.push([...value.nodes])});
    session.setTool('erase');session.begin({x:0,y:0});session.move({x:1,y:0});session.move({x:2,y:0});expect(pending).toHaveLength(3);
    pending[2]!.resolve(false);pending[1]!.resolve(true);pending[0]!.resolve(false);await Promise.resolve();await Promise.resolve();expect(changes.at(-1)).toEqual(['a']);
    session.move({x:3,y:0});const last=pending.at(-1)!;preview.destroy();expect(signals.every(s=>s.aborted)).toBe(true);last.resolve(true);await Promise.resolve();expect(changes.at(-1)).toEqual([]);session.dispose();state.destroy();
  });
  it('aborts preview on graph change and ignores the late result',async()=>{
    const state=createGraphState(graph());const pending=deferred();let signal!:AbortSignal;const changes:string[][]=[];
    const session=createWorkflowWhiteboard({state,bounds,createId:()=>'',request:()=> 'reject',confirmErase:()=>true});
    const preview=bindWhiteboardErasePreview({state,session,radius:()=>1,targets:()=>[{id:'a',kind:'node',intersects:()=>false,intersectsAsync:(_a,_b,_r,s)=>{signal=s;return pending.promise;}}],onChange:value=>changes.push([...value.nodes])});
    session.setTool('erase');session.begin({x:0,y:0});state.updateNode('b',{label:'changed'});expect(signal.aborted).toBe(true);pending.resolve(true);await Promise.resolve();expect(changes.at(-1)).toEqual([]);
    preview.destroy();session.dispose();state.destroy();
  });
  it('reports an unexpected worker failure after cancellation',async()=>{
    const state=createGraphState(graph());let fail!: (error:unknown)=>void;const pending=new Promise<boolean>((_resolve,reject)=>{fail=reject});const onLateError=vi.fn();
    const session=createWorkflowWhiteboard({state,bounds,createId:()=>'',request:()=> 'reject',confirmErase:()=>true,onLateError,annotationIntersectsStrokeAsync:()=>pending});
    session.setTool('erase');session.begin({x:0,y:0});const end=session.end();session.cancel();expect(await end).toBe('cancelled');const error=new Error('late failure');fail(error);await Promise.resolve();await Promise.resolve();expect(onLateError).toHaveBeenCalledWith(error);session.dispose();state.destroy();
  });
  it('unsubscribes the graph revision listener after async completion',async()=>{
    const state=createGraphState(graph());const original=state.subscribeChanges.bind(state);const unsubscribed=vi.fn();
    const subscribe=vi.spyOn(state,'subscribeChanges').mockImplementation(listener=>{const stop=original(listener);return ()=>{unsubscribed();stop();};});
    const session=createWorkflowWhiteboard({state,bounds,createId:()=>'',request:()=> 'reject',confirmErase:()=>true,annotationIntersectsStrokeAsync:async()=>false});
    session.setTool('erase');session.begin({x:0,y:0});expect(await session.end()).toBe('cancelled');expect(subscribe).toHaveBeenCalled();expect(unsubscribed).toHaveBeenCalledTimes(1);session.dispose();state.destroy();
  });
  it('preserves segment endpoints when a preview callback emits nested moves',()=>{
    const state=createGraphState(graph());const segments: number[][]=[];let nested=false;
    const session=createWorkflowWhiteboard({state,bounds,createId:()=>'',request:()=> 'reject',confirmErase:()=>true});
    const preview=bindWhiteboardErasePreview({state,session,radius:()=>1,targets:()=>[{id:'a',kind:'node',intersects:(from,to)=>{segments.push([from.x,to.x]);if(to.x===1&&!nested){nested=true;session.move({x:2,y:0});}return false;}}],onChange:()=>{}});
    session.setTool('erase');session.begin({x:0,y:0});session.move({x:1,y:0});session.move({x:3,y:0});
    expect(segments).toEqual([[0,0],[0,1],[1,2],[2,3]]);preview.destroy();session.dispose();state.destroy();
  });
  it('reports both an async failure and a cleanup notification failure, including undefined',async()=>{
    const state=createGraphState(graph());const errors:unknown[]=[];
    const session=createWorkflowWhiteboard({state,bounds,createId:()=>'',request:()=> 'reject',confirmErase:()=>true});
    const preview=bindWhiteboardErasePreview({state,session,radius:()=>1,targets:()=>[{id:'a',kind:'node',intersects:()=>false,intersectsAsync:()=>Promise.reject(undefined)}],onChange:()=>{throw undefined;},onError:error=>errors.push(error)});
    session.setTool('erase');session.begin({x:0,y:0});await Promise.resolve();await Promise.resolve();await Promise.resolve();
    expect(errors).toHaveLength(1);expect(errors[0]).toBeInstanceOf(AggregateError);expect((errors[0] as AggregateError).errors).toEqual([undefined,undefined]);preview.destroy();session.dispose();state.destroy();
  });
  it('aborts pending preview work when a later synchronous target throws',async()=>{
    const state=createGraphState(graph());const pending=deferred();let signal!:AbortSignal;const changes:string[][]=[];const failure=new Error('hit failed');
    const session=createWorkflowWhiteboard({state,bounds,createId:()=>'',request:()=> 'reject',confirmErase:()=>true});
    const preview=bindWhiteboardErasePreview({state,session,radius:()=>1,targets:()=>[
      {id:'a',kind:'node',intersects:()=>false,intersectsAsync:(_a,_b,_r,s)=>{signal=s;return pending.promise;}},
      {id:'b',kind:'node',intersects:()=>{throw failure;}},
    ],onChange:value=>changes.push([...value.nodes])});
    session.setTool('erase');expect(()=>session.begin({x:0,y:0})).toThrow(failure);expect(signal.aborted).toBe(true);pending.resolve(true);await Promise.resolve();expect(changes.at(-1)).toEqual([]);preview.destroy();session.dispose();state.destroy();
  });
  it.each(['targets','radius'] as const)('queues a move triggered inside %s without losing a segment',trigger=>{
    const state=createGraphState(graph());const segments:number[][]=[];let nested=false;
    const session=createWorkflowWhiteboard({state,bounds,createId:()=>'',request:()=> 'reject',confirmErase:()=>true});
    const maybeMove=()=>{if(!nested){nested=true;session.move({x:1,y:0});}};
    const preview=bindWhiteboardErasePreview({state,session,radius:()=>{if(trigger==='radius')maybeMove();return 1;},targets:()=>{if(trigger==='targets')maybeMove();return [{id:'a',kind:'node',intersects:(from,to)=>{segments.push([from.x,to.x]);return false;}}];},onChange:()=>{}});
    session.setTool('erase');session.begin({x:0,y:0});session.move({x:2,y:0});expect(segments).toEqual([[0,0],[0,1],[1,2]]);
    preview.destroy();session.dispose();state.destroy();
  });
  it('keeps a replacement gesture started by an old preview abort listener',()=>{
    const state=createGraphState(graph());const signals:AbortSignal[]=[];let replaced=false;
    const session=createWorkflowWhiteboard({state,bounds,createId:()=>'',request:()=> 'reject',confirmErase:()=>true});
    const preview=bindWhiteboardErasePreview({state,session,radius:()=>1,targets:()=>[{id:'a',kind:'node',intersects:()=>false,intersectsAsync:(_a,_b,_r,signal)=>{signals.push(signal);signal.addEventListener('abort',()=>{if(!replaced){replaced=true;session.begin({x:10,y:10});}});return Promise.resolve(false);}}],onChange:()=>{}});
    session.setTool('erase');session.begin({x:0,y:0});session.cancel();session.move({x:11,y:10});expect(session.getState()?.points).toEqual([{x:10,y:10},{x:11,y:10}]);expect(signals.map(signal=>signal.aborted)).toEqual([true,false,false]);
    preview.destroy();session.dispose();state.destroy();
  });
  it('keeps replacement events when the old target provider cancels, restarts and throws',()=>{
    const state=createGraphState(graph());const segments:number[][]=[];let first=true;const failure=new Error('old callback failed');
    const session=createWorkflowWhiteboard({state,bounds,createId:()=>'',request:()=> 'reject',confirmErase:()=>true});
    const preview=bindWhiteboardErasePreview({state,session,radius:()=>1,targets:()=>{if(first){first=false;session.cancel();session.begin({x:10,y:10});throw failure;}return [{id:'a',kind:'node',intersects:(from,to)=>{segments.push([from.x,to.x]);return false;}}];},onChange:()=>{}});
    session.setTool('erase');expect(()=>session.begin({x:0,y:0})).toThrow(failure);session.move({x:11,y:10});
    expect(segments).toEqual([[10,10],[10,11]]);expect(session.getState()?.points).toEqual([{x:10,y:10},{x:11,y:10}]);preview.destroy();session.dispose();state.destroy();
  });
  it('stops checking targets after an async callback synchronously cancels',async()=>{
    const state=createGraphState(graph());const next=vi.fn(()=>false);const pending=deferred();let signal!:AbortSignal;
    const session=createWorkflowWhiteboard({state,bounds,createId:()=>'',request:()=> 'reject',confirmErase:()=>true});
    const preview=bindWhiteboardErasePreview({state,session,radius:()=>1,targets:()=>[
      {id:'a',kind:'node',intersects:()=>false,intersectsAsync:(_a,_b,_r,s)=>{signal=s;session.cancel();return pending.promise;}},
      {id:'b',kind:'node',intersects:next},
    ],onChange:()=>{}});
    session.setTool('erase');expect(session.begin({x:0,y:0})).toBe(false);expect(signal.aborted).toBe(true);expect(next).not.toHaveBeenCalled();pending.resolve(true);await Promise.resolve();preview.destroy();session.dispose();state.destroy();
  });
  it('reports a late preview rejection after the callback synchronously cancels',async()=>{
    const state=createGraphState(graph());let reject!: (reason:unknown)=>void;const pending=new Promise<boolean>((_resolve,fail)=>{reject=fail;});const errors=vi.fn();
    const session=createWorkflowWhiteboard({state,bounds,createId:()=>'',request:()=> 'reject',confirmErase:()=>true});
    const preview=bindWhiteboardErasePreview({state,session,radius:()=>1,targets:()=>[{id:'a',kind:'node',intersects:()=>false,intersectsAsync:()=>{session.cancel();return pending;}}],onChange:()=>{},onError:errors});
    session.setTool('erase');session.begin({x:0,y:0});const failure=new Error('late rejection');reject(failure);await Promise.resolve();await Promise.resolve();expect(errors).toHaveBeenCalledWith(failure);preview.destroy();session.dispose();state.destroy();
  });
});
it('does not delete a disjoint freehand annotation at extreme finite coordinates',async()=>{
 const state=createGraphState<WorkflowCanvasNode,WorkflowCanvasEdge>({nodes:[{id:'a',label:'A',type:'whiteboard-freehand',position:{x:1e-300,y:-1e-300},data:{whiteboard:{kind:'freehand',points:[{x:0,y:1e-300},{x:0,y:0}]}}}],edges:[]});
 const session=createWorkflowWhiteboard({state,bounds:()=>({x:1e-300,y:-1e-300,width:0,height:1e-300}),createId:()=>'',request:()=> 'accept',confirmErase:()=>true,eraserRadius:()=>0});
 session.setTool('erase');session.begin({x:0,y:0});session.move({x:1e300,y:1});expect(await session.end()).toBe('cancelled');expect(state.getSnapshot().nodes).toHaveLength(1);session.dispose();state.destroy();
});

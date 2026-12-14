import { describe, expect, it } from 'vitest';
import { createGraphState } from '../graph-state.js';
import { createWorkflowWhiteboard } from '../whiteboard.js';
import { createWorkflowHistory } from '../history.js';
import { serializeWorkflowGraph, deserializeWorkflowGraph } from '../graph-serialization.js';
import { WHITEBOARD_TONES, copyWhiteboardAnnotationStyle, whiteboardToneColors } from '../whiteboard-style.js';
import type { WorkflowCanvasNode, WorkflowCanvasEdge } from '../canvas.js';

describe('annotation style', () => {
  it('validates all Beehexa tone roles and finite positive screen widths', () => {
    for(const tone of WHITEBOARD_TONES) { expect(whiteboardToneColors(tone).stroke).toMatch(/^var\(--bh-color-[a-z]+-9\)$/); expect(whiteboardToneColors(tone).fill).toMatch(/^var\(--bh-color-[a-z]+-3\)$/); }
    for(const width of [0,-1,NaN,Infinity]) expect(()=>copyWhiteboardAnnotationStyle({strokeWidth:width})).toThrow();
    expect(()=>copyWhiteboardAnnotationStyle({tone:'bogus' as never})).toThrow();expect(copyWhiteboardAnnotationStyle({strokeWidth:999999})).toEqual({strokeWidth:999999});
  });
  it('snapshots style at start, persists it, and restores it across undo and redo', async () => {
    const state=createGraphState<WorkflowCanvasNode,WorkflowCanvasEdge>({nodes:[],edges:[]});const history=createWorkflowHistory(state);
    const style: {tone:'green'|'red';strokeWidth:number}={tone:'green',strokeWidth:7};
    const session=createWorkflowWhiteboard({state,bounds:()=>null,createId:()=> 'shape',annotationStyle:()=>style,request:()=> 'accept',confirmErase:()=>true,transact:op=>{history.begin();const result=op();if(result==='committed')history.commit();else history.cancel();return result;}});
    session.setTool('freehand');session.begin({x:0,y:0});style.tone='red';style.strokeWidth=20;expect(await session.end({x:10,y:10})).toBe('committed');
    expect(state.getNode('shape')?.data).toMatchObject({whiteboard:{style:{tone:'green',strokeWidth:7}}});
    const doc=serializeWorkflowGraph(state.getSnapshot(),{x:0,y:0,zoom:1});expect(deserializeWorkflowGraph<WorkflowCanvasNode,WorkflowCanvasEdge>(doc).graph.nodes[0]?.data).toMatchObject({whiteboard:{style:{tone:'green',strokeWidth:7}}});
    expect(history.undo(()=> 'accept')).toBe('committed');expect(history.redo(()=> 'accept')).toBe('committed');expect(state.getNode('shape')?.data).toMatchObject({whiteboard:{style:{tone:'green',strokeWidth:7}}});session.dispose();history.dispose();state.destroy();
  });
  it('rejects invalid style at gesture start without changing the graph', () => {
    const state=createGraphState<WorkflowCanvasNode,WorkflowCanvasEdge>({nodes:[],edges:[]});const session=createWorkflowWhiteboard({state,bounds:()=>null,createId:()=> 'x',annotationStyle:()=>({strokeWidth:NaN}),request:()=> 'accept',confirmErase:()=>true});
    session.setTool('rectangle');expect(()=>session.begin({x:0,y:0})).toThrow();expect(state.getSnapshot().nodes).toEqual([]);expect(session.getState()).toBeNull();session.dispose();state.destroy();
  });
  it('includes host supplied stroke half-width in erase geometry and rejects invalid radius', async () => {
    for(const extra of [0,3]) {
      const node:WorkflowCanvasNode={id:'a',label:'A',type:'whiteboard-freehand',position:{x:0,y:0},width:10,height:10,data:{whiteboard:{kind:'freehand',points:[{x:0,y:0},{x:10,y:0}],originalWidth:10,originalHeight:10}}};
      const state=createGraphState<WorkflowCanvasNode,WorkflowCanvasEdge>({nodes:[node],edges:[]});const session=createWorkflowWhiteboard({state,bounds:()=>({x:0,y:0,width:10,height:10}),createId:()=> 'x',request:()=> 'accept',confirmErase:()=>true,eraserRadius:()=>1,annotationStrokeRadius:()=>extra});
      session.setTool('erase');session.begin({x:5,y:3});expect(await session.end()).toBe(extra?'committed':'cancelled');expect(!!state.getNode('a')).toBe(!extra);session.dispose();state.destroy();
    }
  });
});

it('lets a controlled host propose a styled annotation without applying it', async () => {
  const state=createGraphState<WorkflowCanvasNode,WorkflowCanvasEdge>({nodes:[],edges:[]},{controlled:{nodes:true}});let proposed:unknown;
  const session=createWorkflowWhiteboard({state,bounds:()=>null,createId:()=> 'shape',annotationStyle:()=>({tone:'blue',strokeWidth:5}),request:()=> 'accept',apply:plan=>{proposed=plan.after;return 'proposed';},confirmErase:()=>true});
  session.setTool('rectangle');session.begin({x:0,y:0});expect(await session.end({x:10,y:10})).toBe('proposed');expect(state.getSnapshot().nodes).toEqual([]);expect(proposed).toMatchObject({nodes:[{data:{whiteboard:{style:{tone:'blue',strokeWidth:5}}}}]});session.dispose();state.destroy();
});

it('rejects an invalid stroke radius before deleting an annotation', async () => {
  const node:WorkflowCanvasNode={id:'a',label:'A',type:'whiteboard-rectangle',position:{x:0,y:0},width:10,height:10,data:{whiteboard:{kind:'rectangle'}}};
  const state=createGraphState<WorkflowCanvasNode,WorkflowCanvasEdge>({nodes:[node],edges:[]});const session=createWorkflowWhiteboard({state,bounds:()=>({x:0,y:0,width:10,height:10}),createId:()=> 'x',request:()=> 'accept',confirmErase:()=>true,annotationStrokeRadius:()=>Infinity});
  session.setTool('erase');session.begin({x:0,y:0});await expect(session.end()).rejects.toThrow(/stroke radius/);expect(state.getNode('a')).toBeDefined();session.dispose();state.destroy();
});

it('validates and returns the same single-read proxy snapshot', () => {
  const reads: Record<string,number> = {};
  const style = new Proxy({} as {tone:'green';strokeWidth:number}, {get(_target,key) {
    const name=String(key); reads[name]=(reads[name]??0)+1;
    if(key==='tone') return reads[name]===1?'green':'invalid';
    if(key==='strokeWidth') return reads[name]===1?7:Infinity;
    return undefined;
  }});
  expect(copyWhiteboardAnnotationStyle(style)).toEqual({tone:'green',strokeWidth:7});
  expect(reads).toEqual({tone:1,strokeWidth:1});
});

it('cancels annotation when a style getter changes the graph', async () => {
  const state=createGraphState<WorkflowCanvasNode,WorkflowCanvasEdge>({nodes:[],edges:[]});
  const session=createWorkflowWhiteboard({state,bounds:()=>null,createId:()=> 'new',request:()=> 'accept',confirmErase:()=>true,annotationStyle:()=>({ get tone() {state.addNode({id:'other',label:'Other',position:{x:0,y:0}});return 'blue' as const;}})});
  session.setTool('rectangle');session.begin({x:0,y:0});expect(await session.end({x:2,y:2})).toBe('cancelled');expect(state.getNode('new')).toBeUndefined();expect(state.getNode('other')).toBeDefined();session.dispose();state.destroy();
});

it('does not overwrite a replacement gesture style after a getter reenters', async () => {
  const state=createGraphState<WorkflowCanvasNode,WorkflowCanvasEdge>({nodes:[],edges:[]});let session!: ReturnType<typeof createWorkflowWhiteboard>;let first=true;
  session=createWorkflowWhiteboard({state,bounds:()=>null,createId:()=> 'new',request:()=> 'accept',confirmErase:()=>true,annotationStyle:()=>first?{get tone(){first=false;session.cancel();session.begin({x:5,y:5});return 'blue' as const;}}:{tone:'red'}});
  session.setTool('rectangle');expect(session.begin({x:0,y:0})).toBe(false);expect(await session.end({x:8,y:8})).toBe('committed');expect(state.getNode('new')?.data).toMatchObject({whiteboard:{style:{tone:'red'}}});session.dispose();state.destroy();
});

it('exposes a detached snapshot of the style captured once for the current gesture', () => {
  const state = createGraphState<WorkflowCanvasNode, WorkflowCanvasEdge>({nodes:[],edges:[]});
  const style = {tone:'green' as const, strokeWidth:8}; let calls = 0;
  const session = createWorkflowWhiteboard({state,bounds:()=>null,createId:()=> 'shape',annotationStyle:()=>{calls++; return style;},request:()=> 'accept',confirmErase:()=>true});
  session.setTool('freehand'); session.begin({x:1,y:1});
  const snapshot = session.getAnnotationStyle()!; style.strokeWidth = 3; snapshot.strokeWidth = 12;
  expect(session.getAnnotationStyle()).toEqual({tone:'green',strokeWidth:8}); expect(calls).toBe(1);
  session.cancel(); expect(session.getAnnotationStyle()).toBeUndefined(); session.dispose();
});

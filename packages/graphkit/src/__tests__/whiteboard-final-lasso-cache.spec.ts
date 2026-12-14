import { expect, it } from 'vitest';
import { createGraphState } from '../graph-state.js';
import { createWorkflowWhiteboard } from '../whiteboard.js';
import { whiteboardLassoHitsRect } from '../whiteboard-geometry.js';
import type { WorkflowCanvasNode, WorkflowCanvasEdge } from '../canvas.js';

const path = [{x:0,y:0},{x:10,y:0},{x:10,y:10},{x:0,y:10}];
function rectangle(id:string, log:string[]) {
  const value = id === 'a' ? {x:1,y:1,width:2,height:2} : {x:9,y:9,width:2,height:2};
  return { get x(){log.push(`${id}.x`);return value.x}, get y(){log.push(`${id}.y`);return value.y}, get width(){log.push(`${id}.width`);return value.width}, get height(){log.push(`${id}.height`);return value.height} };
}
const nodes:WorkflowCanvasNode[] = ['a','b'].map(id=>({id,label:id,position:{x:0,y:0}}));
async function draw(session:ReturnType<typeof createWorkflowWhiteboard>, points=path) {
  session.setTool('lasso'); session.begin(points[0]!); for(const point of points.slice(1)) session.move(point); return session.end();
}
it('keeps mode accessor, host bounds getter order and results identical to standalone lasso', async () => {
  const log:string[]=[]; let n=0; const expectedLog:string[]=['bounds:a','bounds:b'];
  const expected = nodes.map((node,i)=>{expectedLog.push('mode');return whiteboardLassoHitsRect(path,rectangle(node.id,expectedLog),i?'full':'partial');});
  const state=createGraphState<WorkflowCanvasNode,WorkflowCanvasEdge>({nodes,edges:[]});
  const options={state,createId:()=> 'shape',request:()=> 'accept' as const,confirmErase:()=>true,bounds:(node:WorkflowCanvasNode)=>{log.push(`bounds:${node.id}`);return rectangle(node.id,log)},get lassoMode(){log.push('mode');return n++ ? 'full' as const : 'partial' as const;}};
  const session=createWorkflowWhiteboard(options);
  try { await draw(session); expect(log).toEqual(expectedLog);expect(state.getSnapshot().nodes.map(node=>!!node.selected)).toEqual(expected); }
  finally {session.dispose();state.destroy();}
});
it('propagates a bounds getter error without applying the selection',async()=>{
  const state=createGraphState<WorkflowCanvasNode,WorkflowCanvasEdge>({nodes,edges:[]});let reads=0;const error=Error('bounds getter failed');
  const session=createWorkflowWhiteboard({state,createId:()=> 'shape',request:()=> 'accept',confirmErase:()=>true,bounds:node=>node.id==='a'?{x:1,y:1,width:2,height:2}:{get x():number{reads++;throw error},y:0,width:1,height:1}});
  try{await expect(draw(session)).rejects.toBe(error);expect(reads).toBe(1);expect(state.getSnapshot().nodes.every(node=>!node.selected)).toBe(true);}finally{session.dispose();state.destroy();}
});
it('does not commit stale selection when a rect getter changes the graph',async()=>{
  const state=createGraphState<WorkflowCanvasNode,WorkflowCanvasEdge>({nodes,edges:[]});let changed=false;
  const session=createWorkflowWhiteboard({state,createId:()=> 'shape',request:()=> 'accept',confirmErase:()=>true,bounds:()=>({get x(){if(!changed){changed=true;state.addNode({id:'external',label:'External',position:{x:0,y:0}});}return 1},y:1,width:2,height:2})});
  try{expect(await draw(session)).toBe('cancelled');expect(state.getNode('external')).toBeDefined();expect(state.getNode('a')?.selected).toBeUndefined();}finally{session.dispose();state.destroy();}
});
it('matches the source for extreme finite geometry',async()=>{
  const huge=Number.MAX_VALUE;const points=[{x:-huge,y:0},{x:huge,y:0},{x:huge,y:1},{x:-huge,y:1}];const area={x:0,y:0,width:1,height:1};
  const expected=whiteboardLassoHitsRect(points,area,'partial');const state=createGraphState<WorkflowCanvasNode,WorkflowCanvasEdge>({nodes:[nodes[0]!],edges:[]});
  const session=createWorkflowWhiteboard({state,createId:()=> 'shape',request:()=> 'accept',confirmErase:()=>true,bounds:()=>area});
  try{await draw(session,points);expect(!!state.getNode('a')?.selected).toBe(expected);}finally{session.dispose();state.destroy();}
});

it('validates an invalid mode after reading the corresponding host rectangle',async()=>{
  const log:string[]=[];let count=0;const state=createGraphState<WorkflowCanvasNode,WorkflowCanvasEdge>({nodes,edges:[]});
  const session=createWorkflowWhiteboard({state,createId:()=> 'shape',request:()=> 'accept',confirmErase:()=>true,bounds:node=>rectangle(node.id,log),get lassoMode(){log.push('mode');return count++ ? 'invalid' as never : 'partial' as const;}});
  const expected:string[]=[];whiteboardLassoHitsRect(path,rectangle('a',expected),'partial');expected.push('mode');expect(()=>whiteboardLassoHitsRect(path,rectangle('b',expected),'invalid' as never)).toThrow(TypeError);
  try{await expect(draw(session)).rejects.toThrow(TypeError);expect(log).toEqual(['mode',...expected]);expect(state.getSnapshot().nodes.every(node=>!node.selected)).toBe(true);}finally{session.dispose();state.destroy();}
});

it('keeps repeated full containment and host rectangle reads identical to the source', async () => {
  const { createWhiteboardLassoEvaluator } = await import('../whiteboard-geometry.js');
  const paths = [
    [{x:0,y:0},{x:12,y:0},{x:12,y:12},{x:6,y:6},{x:0,y:12}],
    [{x:0,y:0},{x:12,y:0},{x:0,y:0},{x:12,y:0},{x:12,y:12},{x:0,y:12}],
    [{x:-Number.MAX_VALUE,y:-1},{x:Number.MAX_VALUE,y:-1},{x:Number.MAX_VALUE,y:1},{x:-Number.MAX_VALUE,y:1}],
  ];
  const areas = [{x:1,y:1,width:1,height:1},{x:4,y:4,width:4,height:4},{x:0,y:0,width:0,height:1},{x:100,y:100,width:2,height:2}];
  for (const path of paths) {
    const evaluate = createWhiteboardLassoEvaluator(path);
    for (const area of [...areas,...areas]) {
      const reads: string[] = [], expectedReads: string[] = [];
      const watched = (log: string[]) => ({get x(){log.push('x');return area.x},get y(){log.push('y');return area.y},get width(){log.push('width');return area.width},get height(){log.push('height');return area.height}});
      const expected = whiteboardLassoHitsRect(path, watched(expectedReads), 'full');
      expect(evaluate(watched(reads), 'full')).toBe(expected);
      expect(reads).toEqual(expectedReads);
    }
  }
});

it('keeps nested full-lasso queries independent when a rectangle getter reenters', async () => {
  const { createWhiteboardLassoEvaluator } = await import('../whiteboard-geometry.js');
  const polygon=[{x:0,y:0},{x:20,y:0},{x:20,y:20},{x:10,y:10},{x:0,y:20}];
  const nested={x:2,y:2,width:1,height:1}; const area={x:4,y:4,width:2,height:2};
  const run=(evaluate:(rect: typeof area)=>boolean) => {
    const log:string[]=[];let entered=false;let inner:boolean|undefined;
    const watched={get x(){log.push('x');if(!entered){entered=true;inner=evaluate(nested)}return area.x},get y(){log.push('y');return area.y},get width(){log.push('width');return area.width},get height(){log.push('height');return area.height}};
    const outer=evaluate(watched);return {inner,outer,log};
  };
  const cached=createWhiteboardLassoEvaluator(polygon);
  expect(run(rect=>cached(rect,'full'))).toEqual(run(rect=>whiteboardLassoHitsRect(polygon,rect,'full')));
});

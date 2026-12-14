import { describe, expect, it, vi } from 'vitest';
import { whiteboardAnnotationAxisScale } from '../whiteboard-annotation-geometry.js';
import { createGraphState } from '../graph-state.js';
import { createWorkflowWhiteboard } from '../whiteboard.js';
import type { WorkflowCanvasNode, WorkflowCanvasEdge } from '../canvas.js';

describe('annotation viewBox scaling', () => {
  it('matches the renderer for zero, sub-unit, missing and resized original dimensions', () => {
    expect(whiteboardAnnotationAxisScale(20,0)).toBe(20);
    expect(whiteboardAnnotationAxisScale(20,0.5)).toBe(20);
    expect(whiteboardAnnotationAxisScale(20,4)).toBe(5);
    expect(whiteboardAnnotationAxisScale(0.5,undefined)).toBe(0.5);
    expect(whiteboardAnnotationAxisScale(20,null)).toBe(1);
    expect(()=>whiteboardAnnotationAxisScale(10,-1)).toThrow();
  });
  it.each([0,0.5])('erases the rendered path using clamped viewBox original %s, not the old unbounded scale', async original => {
    const node:WorkflowCanvasNode={id:'a',label:'A',type:'whiteboard-freehand',position:{x:0,y:0},width:20,height:10,data:{whiteboard:{kind:'freehand',points:[{x:0,y:0},{x:0.5,y:0}],originalWidth:original,originalHeight:original}}};
    const state=createGraphState<WorkflowCanvasNode,WorkflowCanvasEdge>({nodes:[node],edges:[]}); const strokeRadius=vi.fn(()=>0);
    const session=createWorkflowWhiteboard({state,bounds:()=>({x:0,y:0,width:20,height:10}),createId:()=> 'new',request:()=> 'accept',confirmErase:()=>true,annotationStrokeRadius:strokeRadius});
    session.setTool('erase');session.begin({x:15,y:0});expect(await session.end()).toBe('cancelled');expect(state.getNode('a')).toBeDefined();
    session.begin({x:8,y:0});expect(await session.end()).toBe('committed');expect(state.getNode('a')).toBeUndefined();expect(strokeRadius).toHaveBeenCalledTimes(2);session.dispose();state.destroy();
  });
  it('preserves a zoom-adjusted host stroke-radius callback for scaled annotations', async () => {
    const node:WorkflowCanvasNode={id:'a',label:'A',type:'whiteboard-freehand',position:{x:0,y:0},width:20,height:10,data:{whiteboard:{kind:'freehand',points:[{x:0,y:0},{x:0.5,y:0}],originalWidth:0.5,originalHeight:0.5}}};
    const state=createGraphState<WorkflowCanvasNode,WorkflowCanvasEdge>({nodes:[node],edges:[]});const radius=vi.fn(()=>10/(2*2));
    const session=createWorkflowWhiteboard({state,bounds:()=>({x:0,y:0,width:20,height:10}),createId:()=> 'new',request:()=> 'accept',confirmErase:()=>true,annotationStrokeRadius:radius});
    session.setTool('erase');session.begin({x:5,y:2});expect(await session.end()).toBe('committed');expect(radius).toHaveBeenCalledWith(expect.objectContaining({id:'a'}));session.dispose();state.destroy();
  });
});

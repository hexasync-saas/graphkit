import { expect, it } from 'vitest';
import { createGraphState, createWorkflowWhiteboard, type WorkflowCanvasNode, type WorkflowCanvasEdge } from '@beehexa/graphkit';
import { whiteboardVisibleNodes } from '../../demo/whiteboard-visible.js';

it('targets offscreen visible annotations while retaining hidden and collapsed descendants', async () => {
  const nodes: WorkflowCanvasNode[] = [
    {id:'visible', label:'visible', type:'whiteboard-rectangle', position:{x:1000,y:1000}, width:10,height:10},
    {id:'hidden', label:'hidden', type:'whiteboard-rectangle', hidden:true, position:{x:1000,y:1000}, width:10,height:10},
    {id:'group', label:'group', group:{expanded:false}, position:{x:1000,y:1000}, width:20,height:20},
    {id:'child', label:'child', type:'whiteboard-rectangle', parentId:'group', position:{x:0,y:0}, width:10,height:10},
    {id:'hidden-group', label:'hidden group', hidden:true, group:{expanded:true}, position:{x:1000,y:1000}, width:20,height:20},
    {id:'hidden-child', label:'hidden child', type:'whiteboard-rectangle', parentId:'hidden-group', position:{x:0,y:0}, width:10,height:10},
  ];
  const state = createGraphState<WorkflowCanvasNode, WorkflowCanvasEdge>({nodes, edges:[]});
  const visible = whiteboardVisibleNodes(nodes, () => ({width:10, height:10}));
  expect([...visible]).toEqual(['visible','group']);
  const board = createWorkflowWhiteboard({state, createId:()=> 'new', request:()=> 'accept', confirmErase:()=>true,
    bounds:node => visible.has(node.id) ? {x:1000,y:1000,width:node.width ?? 0,height:node.height ?? 0} : null});
  try {
    board.setTool('lasso'); board.begin({x:999,y:999}); board.move({x:1011,y:999}); board.move({x:1011,y:1011}); board.move({x:999,y:1011});
    expect(await board.end()).toBe('committed'); expect(state.getNode('visible')?.selected).toBe(true); expect(state.getNode('child')?.selected).not.toBe(true);
    board.setTool('erase'); board.begin({x:1000,y:1000}); expect(await board.end()).toBe('committed');
    expect(state.getNode('visible')).toBeUndefined(); expect(state.getNode('hidden')).toBeDefined(); expect(state.getNode('child')).toBeDefined(); expect(state.getNode('hidden-child')).toBeDefined();
  } finally {board.dispose(); state.destroy();}
});

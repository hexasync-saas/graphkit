// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvasNode } from '../canvas.js';
const pointer = (type: string, x: number, y: number) => { const event = new MouseEvent(type, { bubbles:true, button:0, clientX:x, clientY:y }); Object.defineProperty(event,'pointerId',{value:9}); return event; };
function setup(node: Partial<WorkflowCanvasNode>, controlled = false) {
 const host = document.createElement('div'); document.body.append(host);
 const canvas = createWorkflowCanvas(host, {nodes:[{id:'a',label:'A',position:{x:0,y:0},width:200,height:100,resizable:true,...node}],edges:[]}, {controlled:{nodes:controlled}});
 const line=host.querySelector<HTMLElement>('[data-resize-line="e"]')!;
 const handle=host.querySelector<HTMLButtonElement>('[data-resize-handle="e"]')!;
 return {host,canvas,line,handle,root:host.querySelector<HTMLElement>('.graphkit-canvas')!};
}
describe('resize visibility', () => {
 it('keeps selection as the default and honors explicit host visibility', () => {
  const {host,canvas}=setup({selected:false});
  const hiddenLine=host.querySelector<HTMLElement>('[data-resize-line="e"]');
  expect(!hiddenLine || hiddenLine.hidden).toBe(true);
  const hiddenHandle=host.querySelector<HTMLButtonElement>('[data-resize-handle="e"]');
  expect(!hiddenHandle || hiddenHandle.closest<HTMLElement>('[data-workflow-control-owner]')?.hidden).toBe(true);
  canvas.graphState.updateNode('a',{resizeVisible:true});
  const line=host.querySelector<HTMLElement>('[data-resize-line="e"]')!;
  const handle=host.querySelector<HTMLButtonElement>('[data-resize-handle="e"]')!;
  expect(line.hidden).toBe(false); expect(handle.closest<HTMLElement>('[data-workflow-control-owner]')!.hidden).toBe(false);
  handle.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true})); expect(canvas.getSnapshot().nodes[0]!.width).toBe(201);
  canvas.graphState.updateNode('a',{selected:true,resizeVisible:false}); expect(line.hidden).toBe(true); expect(handle.closest<HTMLElement>('[data-workflow-control-owner]')!.hidden).toBe(true);
  canvas.graphState.updateNode('a',{resizeVisible:undefined}); expect(line.hidden).toBe(false); canvas.destroy();host.remove();
 });
 it('cancels active gestures and moves focus on hide without committing', () => {
  const {host,canvas,line,handle,root}=setup({selected:false,resizeVisible:true}); const outcomes:string[]=[]; canvas.on('resize',e=>{if(e.outcome)outcomes.push(e.outcome)});
  handle.focus(); expect(document.activeElement).toBe(handle);
  line.dispatchEvent(pointer('pointerdown',0,0));root.dispatchEvent(pointer('pointermove',20,0)); canvas.graphState.updateNode('a',{resizeVisible:false});
  root.dispatchEvent(pointer('pointerup',20,0)); expect(canvas.getSnapshot().nodes[0]!.width).toBe(200); expect(outcomes).toContain('cancelled'); expect(document.activeElement).not.toBe(handle); canvas.destroy();host.remove();
 });
 it('allows unselected controlled resize as a proposal', () => {
  const {host,canvas,line,root}=setup({selected:false,resizeVisible:true},true); const outcomes:string[]=[]; canvas.on('resize',e=>{if(e.outcome)outcomes.push(e.outcome)});
  line.dispatchEvent(pointer('pointerdown',0,0));root.dispatchEvent(pointer('pointermove',20,0));root.dispatchEvent(pointer('pointerup',20,0)); expect(canvas.getSnapshot().nodes[0]!.width).toBe(200); expect(outcomes).toContain('proposed');canvas.destroy();host.remove();
 });
 it('keeps an active explicitly visible resize when selection changes', () => {
  const {host,canvas,line,root}=setup({selected:true,resizeVisible:true});
  line.dispatchEvent(pointer('pointerdown',0,0)); root.dispatchEvent(pointer('pointermove',10,0));
  canvas.graphState.updateNode('a',{selected:false}); root.dispatchEvent(pointer('pointerup',10,0));
  expect(canvas.getSnapshot().nodes[0]!.width).toBe(210); canvas.destroy();host.remove();
 });
 it('rejects invalid host visibility without changing the graph', () => {
  const {host,canvas}=setup({selected:true});
  expect(() => canvas.graphState.updateNode('a',{resizeVisible:'yes' as unknown as boolean})).toThrow(/resize visibility/i);
  expect(canvas.getSnapshot().nodes[0]!.resizeVisible).toBeUndefined();canvas.destroy();host.remove();
 });

});

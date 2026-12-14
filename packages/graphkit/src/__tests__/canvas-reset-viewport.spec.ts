// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

it('plans a cancelled reset without changing viewport when pane size changed', () => {
  const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0}}],edges:[]},{navigation:{maxZoom:0.5,translateExtent:{minX:0,minY:0,maxX:1000,maxY:1000}}});
  const root=host.querySelector<HTMLElement>('.graphkit-canvas')!;let width=800;Object.defineProperties(root,{clientWidth:{get:()=>width},clientHeight:{value:600}});
  canvas.setViewport({x:0,y:0,zoom:0.5});const before=canvas.getViewport();const events:string[]=[];canvas.on('viewport',e=>events.push(e.type));width=1000;
  expect(canvas.resetFlow(()=> 'cancelled')).toBe('cancelled');expect(canvas.getViewport()).toEqual(before);expect(events).toEqual([]);canvas.destroy();host.remove();
});

it('plans host-owned configuration with graph and viewport, and verifies the complete controlled transaction', () => {
  const host=document.createElement('div');document.body.append(host);
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0}}],edges:[]},{controlled:{nodes:true,edges:true},navigation:{controlled:true},interaction:{nodesDraggable:false}});
  const configuration={ get:()=>canvas.interaction.get(), defaults:()=>({nodesDraggable:true,nodesConnectable:true,elementsSelectable:true}), clone:(value:ReturnType<typeof canvas.interaction.get>)=>({...value}), equals:(a:ReturnType<typeof canvas.interaction.get>,b:ReturnType<typeof canvas.interaction.get>)=>a.nodesDraggable===b.nodesDraggable&&a.nodesConnectable===b.nodesConnectable&&a.elementsSelectable===b.elementsSelectable };
  canvas.setViewport({x:10,y:20,zoom:1});const before=canvas.toObject();
  for(const outcome of ['cancelled','proposed'] as const) {
    expect(canvas.resetFlow(plan=>{ expect(plan.configuration.before.nodesDraggable).toBe(false); expect(plan.configuration.after.nodesDraggable).toBe(true); return outcome; },configuration)).toBe(outcome);
    expect(canvas.toObject()).toEqual(before);expect(canvas.interaction.get().nodesDraggable).toBe(false);
  }
  expect(()=>canvas.resetFlow(plan=>{canvas.setGraph(plan.after);canvas.setViewport(plan.after.viewport);return 'committed';},configuration)).toThrow(/complete reset/i);
  expect(canvas.interaction.get().nodesDraggable).toBe(false);
  expect(canvas.resetFlow(plan=>{canvas.setGraph(plan.after);canvas.setViewport(plan.after.viewport);canvas.interaction.setFlags(plan.configuration.after);return 'committed';},configuration)).toBe('committed');
  expect(canvas.toObject()).toEqual({nodes:[],edges:[],viewport:{x:0,y:0,zoom:1}});expect(canvas.interaction.get().nodesDraggable).toBe(true);
  canvas.destroy();host.remove();
});

it('guards reentrant reset across configuration-aware and legacy transactions', () => {
  const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[],edges:[]});
  const config={get:()=>1,defaults:()=>0,clone:(value:number)=>value,equals:(a:number,b:number)=>a===b};
  expect(()=>canvas.resetFlow(()=>canvas.resetFlow(()=> 'cancelled'),config)).toThrow(/already in progress/i);
  expect(()=>canvas.resetFlow(()=>canvas.resetFlow(()=> 'cancelled',config))).toThrow(/already in progress/i);
  expect(canvas.resetFlow(()=> 'cancelled',config)).toBe('cancelled');
  expect(()=>canvas.resetFlow(()=> 'cancelled',null as never)).toThrow(/adapter/i);canvas.destroy();host.remove();
});

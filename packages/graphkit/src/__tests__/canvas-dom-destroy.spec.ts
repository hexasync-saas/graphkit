// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

const graph = () => ({ nodes:[{id:'g',label:'G',position:{x:0,y:0},width:160,height:80,selected:true,resizable:true,group:{expanded:false},handles:[{id:'out',kind:'source' as const,side:'right' as const}]},{id:'b',label:'B',position:{x:300,y:0},width:160,height:80}],edges:[{id:'e',source:'g',target:'b',editable:true,controlPoints:[{x:220,y:30}]}] });
it('leaves host listeners intact when the host destroys the canvas during capture', () => {
  const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,graph(),{jumps:false});
  const root=host.querySelector<HTMLElement>('.graphkit-canvas')!;const toggle=host.querySelector<HTMLElement>('[data-group-toggle]')!;const hostListener=vi.fn();const errors:unknown[]=[];
  const onError=(event:ErrorEvent)=>{errors.push(event.error);event.preventDefault();};window.addEventListener('error',onError);
  try {root.addEventListener('click',()=>canvas.destroy(),{capture:true,once:true});toggle.addEventListener('click',hostListener);toggle.click();expect(hostListener).toHaveBeenCalledOnce();expect(errors).toEqual([]);}
  finally {canvas.destroy();window.removeEventListener('error',onError);host.remove();}
});
it('does not process DOM interaction on retained elements after destruction', () => {
  const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,graph(),{jumps:false});const root=host.querySelector<HTMLElement>('.graphkit-canvas')!;
  const targets=[root,...host.querySelectorAll<HTMLElement>('[data-group-toggle], [data-edge-hit], [data-handle-kind], [data-edge-control], [data-reconnect-edge], [data-resize-handle]')];const errors:unknown[]=[];
  const onError=(event:ErrorEvent)=>{errors.push(event.error);event.preventDefault();};window.addEventListener('error',onError);
  try {canvas.destroy();for(const target of targets){target.dispatchEvent(new MouseEvent('click',{bubbles:true}));target.dispatchEvent(new MouseEvent('pointerdown',{bubbles:true,button:0}));target.dispatchEvent(new KeyboardEvent('keydown',{bubbles:true,key:'Enter'}));}expect(errors).toEqual([]);}
  finally {canvas.destroy();window.removeEventListener('error',onError);host.remove();}
});

// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvasNode } from '../canvas.js';
const node: WorkflowCanvasNode = {id:'a',label:'A',position:{x:0,y:0},width:40,height:40,selected:true,resizable:true,handles:[{id:'h',kind:'source',side:'right'}]};
const setup = () => { const host=document.createElement('div'); document.body.append(host); const canvas=createWorkflowCanvas(host,{nodes:[node],edges:[]}); return {host,canvas,cleanup:()=>{canvas.destroy();host.remove();}}; };
it('does not overwrite the newest labels after nested setTexts in a handle formatter', () => {
  const f=setup(); let reentered=false;
  try { f.canvas.setTexts({accessibility:{handle:()=>{if(!reentered){reentered=true; f.canvas.setTexts({accessibility:{handle:()=> 'New handle',resize:()=> 'New resize'}});}return 'Old handle';},resize:()=> 'Old resize'}});
    expect(f.host.querySelector('[data-handle-kind]')?.getAttribute('aria-label')).toBe('New handle');
    expect(f.host.querySelector('[data-resize-handle]')?.getAttribute('aria-label')).toBe('New resize');
  } finally {f.cleanup();}
});
it('does not mount a removed handle after a formatter changes the graph', () => {
  const f=setup(); let reentered=false;
  try {f.canvas.setGraph({nodes:[{...node,handles:[]}],edges:[]}); f.canvas.setTexts({accessibility:{handle:()=>{if(!reentered){reentered=true;f.canvas.setGraph({nodes:[{...node,handles:[]}],edges:[]});}return 'Stale';}}}); f.canvas.setGraph({nodes:[node],edges:[]});
    expect(f.canvas.graphState.getSnapshot().nodes[0]?.handles).toEqual([]); expect(f.host.querySelector('[data-handle-kind]')).toBeNull();
  } finally {f.cleanup();}
});
it('does not throw or recreate detached controls when a handle formatter destroys the canvas', () => {
  const f=setup(); let armed=false;
  try { f.canvas.setTexts({accessibility:{handle:()=>{if(armed)f.canvas.destroy();return 'Handle';}}}); f.canvas.setGraph({nodes:[{...node,handles:[]}],edges:[]}); armed=true;
    expect(()=>f.canvas.setGraph({nodes:[node],edges:[]})).not.toThrow(); expect(f.host.querySelector('.graphkit-canvas')).toBeNull();
  } finally {f.cleanup();}
});
it('formats a rich card name once for the final card accessible label', () => {
  const host=document.createElement('div'); document.body.append(host); const calls:string[]=[];
  const canvas=createWorkflowCanvas(host,{nodes:[{...node,handles:[],resizable:false,cardLook:{title:'Card title'}}],edges:[]},{texts:{accessibility:{nodeRelations:label=>{calls.push(label);return `Name ${label}`;}}}});
  try {expect(calls).toHaveLength(1);expect(host.querySelector('[data-node-id=a]')?.getAttribute('aria-label')).toMatch(/^Name /);} finally {canvas.destroy();host.remove();}
});
it('stops a resize formatter after it replaces locale during rendering', () => {
  const f=setup(); let triggered=false;
  try {f.canvas.setTexts({accessibility:{resize:()=>{if(!triggered){triggered=true;f.canvas.setTexts({accessibility:{resize:()=> 'New resize'}});}return 'Old resize';}}}); expect([...f.host.querySelectorAll('[data-resize-handle]')].every(button=>button.getAttribute('aria-label')==='New resize')).toBe(true);} finally {f.cleanup();}
});
it('stops control-point creation when the formatter destroys its canvas', () => {
  const host=document.createElement('div'); document.body.append(host); let armed=false;
  const nodes=[{id:'a',label:'A',position:{x:0,y:0},width:40,height:40},{id:'b',label:'B',position:{x:240,y:0},width:40,height:40}];
  const canvas=createWorkflowCanvas(host,{nodes,edges:[]});
  try {canvas.setTexts({accessibility:{moveControlPoint:()=>{if(armed)canvas.destroy();return 'point';}}}); armed=true; expect(()=>canvas.setGraph({nodes,edges:[{id:'e',source:'a',target:'b',editable:true,controlPoints:[{x:120,y:100}]}]})).not.toThrow(); expect(host.querySelector('.graphkit-canvas')).toBeNull();} finally {canvas.destroy();host.remove();}
});
it('keeps the latest resize description when its formatter updates locale reentrantly', () => {
  const f=setup(); let triggered=false;
  try { f.canvas.setTexts({ accessibility: { resizeDescription: () => { if(!triggered) { triggered=true; f.canvas.setTexts({accessibility:{resizeDescription:()=> 'New guidance'}}); } return 'Stale guidance'; } } });
    expect([...f.host.querySelectorAll('[data-resize-handle]')].every(button=>button.getAttribute('aria-description')==='New guidance')).toBe(true);
  } finally { f.cleanup(); }
});

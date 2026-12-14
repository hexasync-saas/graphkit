// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvasNode, type WorkflowCanvasRendererContext } from '../canvas.js';
import { createWorkflowRendererRegistry } from '../renderer-registry.js';

it('exposes explicit default handle sides and updates them without changing graph data', () => {
  const host=document.createElement('div');document.body.append(host);
  const nodes:WorkflowCanvasNode[]=[{id:'a',label:'A',type:'input',sourcePosition:'right',position:{x:0,y:0}},{id:'b',label:'B',type:'output',targetPosition:'left',position:{x:200,y:0}}];
  const canvas=createWorkflowCanvas(host,{nodes,edges:[]},{jumps:false});
  const handle=(id:string)=>host.querySelector<HTMLElement>(`[data-node-id="${id}"] [data-handle-kind]`);
  try {expect(handle('a')?.dataset.handleKind).toBe('source');expect(handle('a')?.style.left).toBe('100%');expect(handle('b')?.dataset.handleKind).toBe('target');expect(handle('b')?.style.left).toBe('0px');
    handle('a')!.click();handle('b')!.click();expect(canvas.getSnapshot().edges).toHaveLength(1);
    const graph=canvas.getSnapshot();canvas.setGraph({...graph,nodes:graph.nodes.map(node=>node.id==='a'?{...node,sourcePosition:'top'}:node)});expect(handle('a')?.style.top).toBe('0px');expect(canvas.getSnapshot().nodes[0].handles).toBeUndefined();
  } finally {canvas.destroy();host.remove();}
});
it('preserves the legacy absence of handles and explicit handle configuration',()=>{
 const host=document.createElement('div');document.body.append(host);const nodes:WorkflowCanvasNode[]=[{id:'a',label:'A',type:'input',position:{x:0,y:0}},{id:'b',label:'B',sourcePosition:'right',handles:[],position:{x:200,y:0}}];const canvas=createWorkflowCanvas(host,{nodes,edges:[]});try{expect(host.querySelectorAll('[data-handle-kind]')).toHaveLength(0);}finally{canvas.destroy();host.remove();}
});
it('proposes connections to a controlled host while honoring built-in node types',()=>{
 const host=document.createElement('div');document.body.append(host);const changes:unknown[]=[];const nodes:WorkflowCanvasNode[]=[{id:'a',label:'A',type:'input',sourcePosition:'bottom',targetPosition:'top',position:{x:0,y:0}},{id:'b',label:'B',type:'output',targetPosition:'top',sourcePosition:'bottom',position:{x:200,y:0}}];const canvas=createWorkflowCanvas(host,{nodes,edges:[]},{controlled:{edges:true},onChange:g=>{changes.push(g);}});try{const a=host.querySelector<HTMLElement>('[data-node-id="a"] [data-handle-kind="source"]')!,b=host.querySelector<HTMLElement>('[data-node-id="b"] [data-handle-kind="target"]')!;expect(host.querySelectorAll('[data-handle-kind]')).toHaveLength(2);a.click();b.click();expect(canvas.getSnapshot().edges).toHaveLength(0);expect((changes.at(-1) as {edges:unknown[]}).edges).toHaveLength(1);}finally{canvas.destroy();host.remove();}
});
it('rejects invalid sides and leaves custom renderer handles host-owned',()=>{
 const host=document.createElement('div');document.body.append(host);try{expect(()=>createWorkflowCanvas(host,{nodes:[{id:'bad',label:'Bad',position:{x:0,y:0},sourcePosition:'invalid' as never}],edges:[]})).toThrow('Invalid default handle side');const canvas=createWorkflowCanvas(host,{nodes:[{id:'custom',label:'Custom',type:'custom',position:{x:0,y:0},sourcePosition:'right'}],edges:[]});try{expect(host.querySelector('[data-handle-kind]')).toBeNull();}finally{canvas.destroy();}}finally{host.remove();}
});
it('offers opt-in Vue Flow built-in default handles while preserving explicit arrays and custom nodes',()=>{
 const host=document.createElement('div');document.body.append(host);const nodes:WorkflowCanvasNode[]=[{id:'default',label:'Default',position:{x:0,y:0}},{id:'input',label:'Input',type:'input',position:{x:100,y:0}},{id:'output',label:'Output',type:'output',position:{x:200,y:0}},{id:'group',label:'Group',type:'group',position:{x:300,y:0}},{id:'explicit',label:'Explicit',type:'default',handles:[],position:{x:400,y:0}}];
 const canvas=createWorkflowCanvas(host,{nodes,edges:[]},{defaultHandles:'vue-flow'});const get=(id:string)=>[...host.querySelectorAll<HTMLElement>(`[data-node-id="${id}"] [data-handle-kind]`)].map(e=>({kind:e.dataset.handleKind,top:e.style.top}));
 try {expect(get('default')).toEqual([{kind:'source',top:'100%'},{kind:'target',top:'0px'}]);expect(get('input')).toEqual([{kind:'source',top:'100%'}]);expect(get('output')).toEqual([{kind:'target',top:'0px'}]);expect(get('group')).toEqual([]);expect(get('explicit')).toEqual([]);}finally{canvas.destroy();host.remove();}
});

it('keeps registered custom renderers responsible for their own handles under the opt-in policy',()=>{
 const host=document.createElement('div');document.body.append(host);const registry=createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(()=>{});registry.register('node','default',container=>{container.textContent='custom';return{update(){},dispose(){}}});const canvas=createWorkflowCanvas(host,{nodes:[{id:'n',label:'N',type:'default',position:{x:0,y:0}}],edges:[]},{defaultHandles:'vue-flow',renderers:registry});try{expect(host.querySelector('[data-handle-kind]')).toBeNull();}finally{canvas.destroy();host.remove();}
});
it('proposes opt-in default-handle connections without mutating controlled edges',()=>{
 const host=document.createElement('div');document.body.append(host);const proposed:unknown[]=[];const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',type:'input',position:{x:0,y:0}},{id:'b',label:'B',type:'output',position:{x:200,y:0}}],edges:[]},{defaultHandles:'vue-flow',controlled:{edges:true},onChange:graph=>{proposed.push(graph);}});try{host.querySelector<HTMLElement>('[data-node-id="a"] [data-handle-kind="source"]')!.click();host.querySelector<HTMLElement>('[data-node-id="b"] [data-handle-kind="target"]')!.click();expect(canvas.getSnapshot().edges).toEqual([]);expect((proposed.at(-1) as {edges:unknown[]}).edges).toHaveLength(1);}finally{canvas.destroy();host.remove();}
});

// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import * as hierarchy from '../hierarchy.js';
import { createWorkflowCanvas, type WorkflowCanvasGraph } from '../canvas.js';
const pointer=(target:Element,type:string,x:number,y:number)=>{const event=new MouseEvent(type,{bubbles:true,button:0,clientX:x,clientY:y});Object.defineProperty(event,'pointerId',{value:7});target.dispatchEvent(event);};
it.each(['pointerup','pointercancel','lostpointercapture'])('restores node drag after stationary pane touch %s', end => {
  const host=document.createElement('div');document.body.append(host);
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:30,y:20},width:40,height:30}],edges:[]},{navigation:{vueFlowGestures:true}});
  const fire=(target:Element,type:string,id:number,x:number)=>{const event=new MouseEvent(type,{bubbles:true,composed:true,button:0,clientX:x,clientY:20});Object.defineProperties(event,{pointerId:{value:id},pointerType:{value:'touch'},isPrimary:{value:id===7}});target.dispatchEvent(event);};
  try {canvas.setViewport({x:0,y:0,zoom:1});const root=host.querySelector<HTMLElement>('.graphkit-canvas')!,node=host.querySelector<HTMLElement>('[data-node-id=a]')!;
    fire(node,'pointerdown',7,20);fire(root,'pointerdown',8,150);fire(root,end,8,150);if(end==='lostpointercapture') fire(root,'pointerup',8,150);fire(root,'pointermove',7,30);fire(root,'pointerup',7,30);
    expect(canvas.getSnapshot().nodes[0]?.position.x).toBe(40);
  } finally {canvas.destroy();host.remove();}
});
it('does not retain a pinch when its viewport start listener cancels the node gesture',()=>{
  const host=document.createElement('div');document.body.append(host);
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:30,y:20},width:40,height:30}],edges:[]},{navigation:{vueFlowGestures:true}});
  const fire=(target:Element,type:string,id:number,x:number)=>{const event=new MouseEvent(type,{bubbles:true,composed:true,button:0,clientX:x,clientY:20});Object.defineProperties(event,{pointerId:{value:id},pointerType:{value:'touch'},isPrimary:{value:id===7}});target.dispatchEvent(event);};
  try {canvas.setViewport({x:0,y:0,zoom:1});const root=host.querySelector<HTMLElement>('.graphkit-canvas')!,node=host.querySelector<HTMLElement>('[data-node-id=a]')!;
    let cancel=true;canvas.on('viewport',event=>{if(event.type==='start' && cancel){cancel=false;fire(root,'pointercancel',7,20);}});
    fire(node,'pointerdown',7,20);fire(root,'pointerdown',8,150);fire(root,'pointerup',8,150);
    fire(node,'pointerdown',7,20);fire(root,'pointermove',7,30);fire(root,'pointerup',7,30);
    expect(canvas.getSnapshot().nodes[0]?.position.x).toBe(40);
  } finally {canvas.destroy();host.remove();}
});
it.each([[false,false],[true,false],[false,true],[true,true]] as const)('stops touch group movement after a second contact (controlled=%s, cancel=%s)',(controlled,cancel)=>{
  const host=document.createElement('div');document.body.append(host);const proposed:WorkflowCanvasGraph[]=[];const native=vi.fn();document.addEventListener('pointerdown',native);
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',selected:true,position:{x:30,y:20},width:40,height:30},{id:'b',label:'B',selected:true,position:{x:160,y:20},width:40,height:30}],edges:[]},{controlled:{nodes:controlled},onChange:graph=>{proposed.push(graph);}});
  const touchPointer=(target:Element,type:string,x:number)=>{const event=new MouseEvent(type,{bubbles:true,button:0,clientX:x,clientY:20});Object.defineProperties(event,{pointerId:{value:7},pointerType:{value:'touch'}});target.dispatchEvent(event);};
  try {canvas.setViewport({x:0,y:0,zoom:1});const root=host.querySelector<HTMLElement>('.graphkit-canvas')!,node=host.querySelector<HTMLElement>('[data-node-id=a]')!;
    touchPointer(node,'pointerdown',20);touchPointer(root,'pointermove',30);
    const second=new MouseEvent('pointerdown',{bubbles:true,button:0});Object.defineProperties(second,{pointerId:{value:8},pointerType:{value:'touch'}});document.dispatchEvent(second);
    touchPointer(root,'pointermove',50);touchPointer(root,cancel?'pointercancel':'pointerup',50);
    const graph=controlled && !cancel?proposed.at(-1)!:canvas.getSnapshot();expect(graph.nodes.map(item=>item.position.x)).toEqual(cancel?[30,160]:[40,170]);expect(native).toHaveBeenCalledOnce();
  } finally {canvas.destroy();host.remove();document.removeEventListener('pointerdown',native);}
});
it('continues a touch drag if the second contact leaves before any movement',()=>{
  const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:30,y:20},width:40,height:30}],edges:[]});
  const touchPointer=(target:Element,type:string,x:number)=>{const event=new MouseEvent(type,{bubbles:true,button:0,clientX:x,clientY:20});Object.defineProperties(event,{pointerId:{value:7},pointerType:{value:'touch'}});target.dispatchEvent(event);};
  const second=(type:string)=>{const event=new MouseEvent(type,{bubbles:true,button:0});Object.defineProperties(event,{pointerId:{value:8},pointerType:{value:'touch'}});document.dispatchEvent(event);};
  try {canvas.setViewport({x:0,y:0,zoom:1});const root=host.querySelector<HTMLElement>('.graphkit-canvas')!,node=host.querySelector<HTMLElement>('[data-node-id=a]')!;
    touchPointer(node,'pointerdown',20);second('pointerdown');second('pointerup');touchPointer(root,'pointermove',30);touchPointer(root,'pointerup',30);
    expect(canvas.getSnapshot().nodes[0]?.position.x).toBe(40);
  } finally {canvas.destroy();host.remove();}
});
it.each([false,true])('does not resume the first touch drag after the second touch moved (controlled=%s)',controlled=>{
  const host=document.createElement('div');document.body.append(host);const proposed:WorkflowCanvasGraph[]=[];const hostMoves:number[]=[];
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:30,y:20},width:40,height:30}],edges:[]},{controlled:{nodes:controlled},onChange:graph=>{proposed.push(graph);}});
  const fire=(target:EventTarget,type:string,id:number,x:number)=>{const event=new MouseEvent(type,{bubbles:true,composed:true,button:0,clientX:x,clientY:20});Object.defineProperties(event,{pointerId:{value:id},pointerType:{value:'touch'}});target.dispatchEvent(event);};
  const onMove=(event:Event)=>hostMoves.push((event as PointerEvent).pointerId);document.addEventListener('pointermove',onMove);
  try {canvas.setViewport({x:0,y:0,zoom:1});const root=host.querySelector<HTMLElement>('.graphkit-canvas')!,node=host.querySelector<HTMLElement>('[data-node-id=a]')!;
    fire(node,'pointerdown',7,20);fire(root,'pointermove',7,30);fire(document,'pointerdown',8,80);fire(document,'pointermove',8,90);fire(document,'pointerup',8,90);fire(root,'pointermove',7,50);fire(root,'pointerup',7,50);
    const graph=controlled?proposed.at(-1)!:canvas.getSnapshot();expect(graph.nodes[0]?.position.x).toBe(40);expect(hostMoves).toContain(8);
  } finally {canvas.destroy();host.remove();document.removeEventListener('pointermove',onMove);}
});
it('forgets a touch cancelled by a non-composed long-press event in a closed shadow root',()=>{
  const shell=document.createElement('div');document.body.append(shell);const shadow=shell.attachShadow({mode:'closed'});const host=document.createElement('div');shadow.append(host);
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:30,y:20},width:40,height:30}],edges:[]});
  const fire=(target:Element,type:string,id:number,x:number)=>{const event=new MouseEvent(type,{bubbles:true,composed:true,button:0,clientX:x,clientY:20});Object.defineProperties(event,{pointerId:{value:id},pointerType:{value:'touch'}});target.dispatchEvent(event);};
  try {canvas.setViewport({x:0,y:0,zoom:1});const root=host.querySelector<HTMLElement>('.graphkit-canvas')!,node=host.querySelector<HTMLElement>('[data-node-id=a]')!;
    fire(node,'pointerdown',7,20);const cancel=new Event('pointercancel',{bubbles:true});Object.defineProperty(cancel,'pointerId',{value:7});root.dispatchEvent(cancel);
    fire(node,'pointerdown',8,20);fire(root,'pointermove',8,30);fire(root,'pointerup',8,30);
    expect(canvas.getSnapshot().nodes[0]?.position.x).toBe(40);
  } finally {canvas.destroy();shell.remove();}
});
it('forgets interrupted touch contacts when the window loses focus',()=>{
  const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:30,y:20},width:40,height:30}],edges:[]});
  const fire=(target:Element,type:string,id:number,x:number)=>{const event=new MouseEvent(type,{bubbles:true,button:0,clientX:x,clientY:20});Object.defineProperties(event,{pointerId:{value:id},pointerType:{value:'touch'}});target.dispatchEvent(event);};
  try {canvas.setViewport({x:0,y:0,zoom:1});const root=host.querySelector<HTMLElement>('.graphkit-canvas')!,node=host.querySelector<HTMLElement>('[data-node-id=a]')!;
    fire(node,'pointerdown',7,20);window.dispatchEvent(new Event('blur'));
    fire(node,'pointerdown',8,20);fire(root,'pointermove',8,30);fire(root,'pointerup',8,30);
    expect(canvas.getSnapshot().nodes[0]?.position.x).toBe(40);
  } finally {canvas.destroy();host.remove();}
});
it.each([false,true])('tracks changed viewport while dragging a selected group (controlled=%s)',controlled=>{
  for (const [nextViewport, pointerX, snap, expected] of [[{x:20,y:0,zoom:1},25,false,[15,145]],[{x:20,y:0,zoom:1},25,true,[20,150]],[{x:0,y:0,zoom:2},24,false,[22,152]]] as const) {
    const host=document.createElement('div');document.body.append(host);const proposed:WorkflowCanvasGraph[]=[];
    const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',selected:true,position:{x:30,y:20},width:40,height:30},{id:'b',label:'B',selected:true,position:{x:160,y:20},width:40,height:30}],edges:[]},{controlled:{nodes:controlled},onChange:graph=>{proposed.push(graph);},...(snap?{snapGrid:[10,10],multiDragSnapReference:'selection' as const}:{})});
    try { canvas.setViewport({x:0,y:0,zoom:1}); const root=host.querySelector<HTMLElement>('.graphkit-canvas')!, node=host.querySelector<HTMLElement>('[data-node-id=a]')!;
      pointer(node,'pointerdown',20,20);canvas.setViewport(nextViewport);pointer(root,'pointermove',pointerX,20);pointer(root,'pointerup',pointerX,20);
      const graph=controlled?proposed.at(-1)!:canvas.getSnapshot();expect(graph.nodes.map(item=>item.position.x)).toEqual(expected);
    } finally { canvas.destroy();host.remove(); }
  }
});
function run(constrained:boolean,controlled:boolean,nested:boolean) {
 const host=document.createElement('div');document.body.append(host);const proposed:WorkflowCanvasGraph[]=[];
 const nodes:WorkflowCanvasGraph['nodes']=nested?[{id:'p',label:'P',group:{expanded:true},position:{x:30.25,y:10.5},width:180,height:100},{id:'a',label:'A',parentId:'p',selected:true,origin:[.5,.5],position:{x:35.5,y:30.5},width:40,height:30},{id:'b',label:'B',selected:true,position:{x:260.7,y:20.1},width:40,height:30}]:[{id:'a',label:'A',selected:true,position:{x:30.2,y:20.3},width:40,height:30},{id:'b',label:'B',selected:true,position:{x:160.7,y:20.1},width:40,height:30}];
 const canvas=createWorkflowCanvas(host,{nodes,edges:[]},{controlled:{nodes:controlled},onChange:graph=>{proposed.push(graph);},snapGrid:[10,10],multiDragSnapReference:'selection',...(constrained?{nodeExtent:[[-10000,-10000],[10000,10000]] as [[number,number],[number,number]]}:{})});
 const moves:unknown[]=[];canvas.on('move',event=>moves.push(event));
 try {canvas.setViewport({x:0,y:0,zoom:1});const root=host.querySelector<HTMLElement>('.graphkit-canvas')!,node=host.querySelector<HTMLElement>('[data-node-id=a]')!;pointer(node,'pointerdown',30,20);pointer(root,'pointermove',47,25);Object.defineProperty(node,'offsetWidth',{configurable:true,value:60});pointer(root,'pointermove',57,35);pointer(root,'pointerup',57,35);return {moves,graph:controlled?proposed.at(-1):canvas.getSnapshot()};}finally{canvas.destroy();host.remove();}
}
it.each([false,true])('matches full-baseline behavior for root and nested selections (controlled=%s)',controlled=>{for(const nested of [false,true])expect(run(false,controlled,nested)).toEqual(run(true,controlled,nested));});
it('avoids one hierarchy resolve per unconstrained drag move',()=>{const spy=vi.spyOn(hierarchy,'resolveWorkflowHierarchy');function calls(constrained:boolean){const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:20,y:20},width:40,height:40}],edges:[]},{...(constrained?{nodeExtent:[[-10000,-10000],[10000,10000]] as [[number,number],[number,number]]}:{})});try{canvas.setViewport({x:0,y:0,zoom:1});const root=host.querySelector<HTMLElement>('.graphkit-canvas')!,node=host.querySelector<HTMLElement>('[data-node-id=a]')!;pointer(node,'pointerdown',20,20);spy.mockClear();pointer(root,'pointermove',35,30);return spy.mock.calls.length;}finally{canvas.destroy();host.remove();}}try{const baseline=calls(true),optimized=calls(false);expect(optimized).toBe(baseline-1);}finally{spy.mockRestore();}});

// @vitest-environment jsdom
import { hasWorkflowInteractiveRole } from '../interactive-roles.js';
import { afterEach, expect, it, vi } from 'vitest';
import { createWorkflowCanvas, createWorkflowRendererRegistry, type WorkflowCanvasRendererContext } from '../index.js';
afterEach(() => document.body.replaceChildren());
function setup(role: string, controlled = false, shadow = false, vue = false) {
  const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(() => {});
  registry.register('node','custom', container => { const wrap = document.createElement('div'); wrap.className = 'grab'; container.append(wrap); const target = shadow ? wrap.attachShadow({mode:'open'}) : wrap; const control = document.createElement('span'); control.setAttribute('role',role); control.tabIndex = 0; target.append(control); return {update(){},dispose(){wrap.remove();}}; });
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host,{nodes:[{id:'a',type:'custom',label:'A',selected:true,position:{x:0,y:0},width:100,height:50,...(vue?{dragHandle:'.grab'}:{})}],edges:[]},{renderers:registry,jumps:false,controlled:{nodes:controlled},gesture:{interactiveDragHandle:vue?'vue-flow':'legacy'}});
  const node=host.querySelector<HTMLElement>('[data-node-id=a]')!; const root=host.querySelector<HTMLElement>('.graphkit-canvas')!; const wrap=node.querySelector<HTMLElement>('.grab')!; const control=(shadow?wrap.shadowRoot!:wrap).querySelector<HTMLElement>('[role]')!;
  node.setPointerCapture=vi.fn(); const proposals=vi.fn();canvas.graphState.subscribeProposals(proposals);
  return {host,canvas,node,root,control,proposals};
}
function pointer(type:string,x:number) {const event=new MouseEvent(type,{bubbles:true,composed:true,cancelable:true,button:0,clientX:x,clientY:20});Object.defineProperty(event,'pointerId',{value:7});return event;}
it.each(['radio','tab','menuitem','spinbutton','link','menuitemcheckbox','menuitemradio','searchbox','option','gridcell','treeitem','scrollbar'])('leaves %s pointer, click and Delete to a host control', role => {
  for (const controlled of [false,true]) for (const shadow of [false,true]) {
    const f=setup(role,controlled,shadow); const down=vi.fn(),click=vi.fn(),key=vi.fn(),nodeClick=vi.fn(); f.canvas.on('nodeClick',nodeClick); f.control.addEventListener('pointerdown',down);f.control.addEventListener('click',click);f.control.addEventListener('keydown',key);
    f.control.dispatchEvent(pointer('pointerdown',10));f.root.dispatchEvent(pointer('pointermove',50));f.root.dispatchEvent(pointer('pointerup',50));f.control.dispatchEvent(new MouseEvent('click',{bubbles:true,composed:true}));
    f.control.focus();const e=new KeyboardEvent('keydown',{key:'Delete',code:'Delete',bubbles:true,composed:true,cancelable:true});f.control.dispatchEvent(e);
    expect(nodeClick).not.toHaveBeenCalled();expect(down).toHaveBeenCalledOnce();expect(click).toHaveBeenCalledOnce();expect(key).toHaveBeenCalledOnce();expect(e.defaultPrevented).toBe(false);expect(f.canvas.getSnapshot().nodes[0]?.position.x).toBe(0);expect(f.canvas.getSnapshot().nodes).toHaveLength(1);expect(f.proposals).not.toHaveBeenCalled();f.canvas.destroy();f.host.remove();
  }
});
it.each(['radio','tab','menuitem','spinbutton','link','menuitemcheckbox','menuitemradio','searchbox','option','gridcell','treeitem','scrollbar'])('preserves explicit vue-flow drag handles on %s',role=>{const f=setup(role,false,false,true);f.control.dispatchEvent(pointer('pointerdown',10));f.root.dispatchEvent(pointer('pointermove',50));f.root.dispatchEvent(pointer('pointerup',50));expect(f.canvas.getSnapshot().nodes[0]!.position.x).toBe(40);f.canvas.destroy();});
it.each([0,-1])('leaves a focusable separator tabindex %s to its host', tabindex=>{const f=setup('separator');f.control.tabIndex=tabindex;const received=vi.fn();f.control.addEventListener('pointerdown',received);f.control.dispatchEvent(pointer('pointerdown',10));f.root.dispatchEvent(pointer('pointermove',50));f.root.dispatchEvent(pointer('pointerup',50));expect(received).toHaveBeenCalledOnce();expect(f.canvas.getSnapshot().nodes[0]!.position.x).toBe(0);f.canvas.destroy();});
it('allows dragging from a decorative separator and an explicit vue-flow separator handle',()=>{for(const explicit of [false,true]){const f=setup('separator',false,false,explicit);if(!explicit)f.control.removeAttribute('tabindex');f.control.dispatchEvent(pointer('pointerdown',10));f.root.dispatchEvent(pointer('pointermove',50));f.root.dispatchEvent(pointer('pointerup',50));expect(f.canvas.getSnapshot().nodes[0]!.position.x).toBe(40);f.canvas.destroy();}});

it('tracks role fallback and changes at each event without treating a noninteractive role as a control',()=>{
 const f=setup('none radio');f.control.setAttribute('role','bogus radio');const protectedEvent=pointer('pointerdown',10);f.control.dispatchEvent(protectedEvent);expect(protectedEvent.defaultPrevented).toBe(false);expect(f.node.setPointerCapture).not.toHaveBeenCalled();
 f.control.setAttribute('role','heading radio');f.control.dispatchEvent(pointer('pointerdown',10));f.root.dispatchEvent(pointer('pointermove',50));f.root.dispatchEvent(pointer('pointerup',50));expect(f.canvas.getSnapshot().nodes[0]!.position.x).toBe(40);f.canvas.destroy();
});
it('protects a renderer control even when it carries a data-node-id attribute',()=>{
 const f=setup('radio');f.control.dataset.nodeId='a';const received=vi.fn();const nodeClick=vi.fn();f.canvas.on('nodeClick',nodeClick);f.control.addEventListener('pointerdown',received);f.control.dispatchEvent(pointer('pointerdown',10));f.root.dispatchEvent(pointer('pointermove',50));f.root.dispatchEvent(pointer('pointerup',50));f.control.dispatchEvent(new MouseEvent('click',{bubbles:true,composed:true}));expect(nodeClick).not.toHaveBeenCalled();expect(received).toHaveBeenCalledOnce();expect(f.canvas.getSnapshot().nodes[0]!.position.x).toBe(0);f.canvas.destroy();
});

it('releases wrapper identity after canvas destruction',()=>{const f=setup('radio');expect(hasWorkflowInteractiveRole(f.node)).toBe(false);f.canvas.destroy();expect(hasWorkflowInteractiveRole(f.node)).toBe(true);});

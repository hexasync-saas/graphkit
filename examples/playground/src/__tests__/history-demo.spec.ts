// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

async function setup() {
  vi.resetModules();
  document.body.innerHTML = `<div id="canvas" style="width:800px;height:500px"></div><span id="status"></span><select id="decision"><option value="accept">accept</option><option value="reject">reject</option><option value="defer">defer</option></select><input type="checkbox" id="confirm-cut" checked>${['copy','cut','paste','undo','redo','insert','delete','group','reparent','align','add-external','external'].map(id => `<button id="${id}"></button>`).join('')}`;
  await import('../../demo/history-demo.js');
  const click = (selector: string, ctrlKey = false) => { const el = document.querySelector(selector); if (!el) throw Error(`Missing ${selector}`); el.dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey })); };
  const status = () => document.querySelector('#status')!.textContent!;
  const wait = async (text: string) => { await vi.waitFor(() => expect(status()).toContain(text)); };
  return { click, status, wait };
}
// Transform the demo and its canvas once; every case still re-evaluates a fresh module after vi.resetModules().
beforeAll(async () => { await setup(); window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false })); document.body.innerHTML = ''; });
afterEach(() => { window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false })); document.body.innerHTML = ''; });
describe('history demo actions', () => {
  it('confirms deletion and undoes/redoes the accepted result', async () => {
    const { click, wait } = await setup(); click('[data-node-id="fetch"]');
    const confirm = document.querySelector<HTMLInputElement>('#confirm-cut')!; confirm.checked = false; click('#delete'); await wait('Delete: cancelled'); expect(document.querySelector('[data-node-id="fetch"]')).not.toBeNull();
    confirm.checked = true; click('#delete'); await wait('Delete: committed'); expect(document.querySelector('[data-node-id="fetch"]')).toBeNull();
    click('#undo'); expect(document.querySelector('[data-node-id="fetch"]')).not.toBeNull(); click('#redo'); expect(document.querySelector('[data-node-id="fetch"]')).toBeNull();
  });
  it('reparents and toggles groups with undo and redo', async () => {
    const { click, status } = await setup(); click('[data-node-id="fetch"]'); click('#group'); expect(status()).toContain('Group: committed');
    click('[data-node-id="process"]'); click('#reparent'); expect(status()).toContain('Reparent: committed');
    click('#undo'); expect(status()).toContain('Undo: committed'); click('#redo'); expect(status()).toContain('Redo: committed');
    click('[data-group-toggle]'); expect(status()).toContain('Group toggle: committed');
    expect(document.querySelector('[data-node-id="process"]')).toBeNull(); click('#undo'); expect(document.querySelector('[data-node-id="process"]')).not.toBeNull();
    click('#redo'); expect(document.querySelector('[data-node-id="process"]')).toBeNull();
  });
  it('aligns selected nodes and does not claim a proposal when nothing can be aligned', async () => {
    const { click, status } = await setup(); click('[data-node-id="fetch"]'); click('[data-node-id="process"]', true);
    const process = () => document.querySelector<HTMLElement>('[data-node-id="process"]')!; const before = process().style.left;
    const decision = document.querySelector<HTMLSelectElement>('#decision')!; decision.value = 'defer'; click('#align'); expect(status()).toContain('Align: proposed'); expect(process().style.left).toBe(before);
    decision.value = 'accept'; click('#align'); expect(status()).toContain('Align: committed'); expect(process().style.left).not.toBe(before);
    click('#undo'); expect(process().style.left).toBe(before); click('#redo'); expect(process().style.left).not.toBe(before);
  });
  it('adds an external step and supports undo and redo', async () => {
    const { click, wait } = await setup(); click('#add-external'); await wait('External drop: committed');
    expect(document.querySelector('[data-node-id^="external-"]')).not.toBeNull(); click('#undo'); expect(document.querySelector('[data-node-id^="external-"]')).toBeNull();
    click('#redo'); expect(document.querySelector('[data-node-id^="external-"]')).not.toBeNull();
  });
  it('connects handles and undoes/redoes the connection', async () => {
    const { click } = await setup();
    click('[data-node-id="fetch"] [data-handle-kind="source"]');
    click('[data-node-id="process"] [data-handle-kind="target"]');
    expect(document.querySelector('[data-edge-id^="connection-"]')).not.toBeNull();
    click('#undo'); expect(document.querySelector('[data-edge-id^="connection-"]')).toBeNull();
    click('#redo'); expect(document.querySelector('[data-edge-id^="connection-"]')).not.toBeNull();
  });
  it('asks for delete confirmation from the context menu', async () => {
    const { wait } = await setup(); const node = document.querySelector('[data-node-id="fetch"]')!;
    node.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 10, clientY: 10 }));
    const menuItem = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(item => item.textContent === 'Delete'); expect(menuItem).toBeDefined();
    document.querySelector<HTMLInputElement>('#confirm-cut')!.checked = false; menuItem!.click(); await wait('Delete: cancelled');
    expect(document.querySelector('[data-node-id="fetch"]')).not.toBeNull();
  });

});
it('routes keyboard deletion through confirmation and one undoable transaction', async () => {
 const {click,wait} = await setup();click('[data-node-id="fetch"]');const node=document.querySelector<HTMLElement>('[data-node-id="fetch"]')!;node.focus();
 node.dispatchEvent(new KeyboardEvent('keydown',{key:'Delete',code:'Delete',bubbles:true,cancelable:true}));await wait('Delete: committed');expect(document.querySelector('[data-node-id="fetch"]')).toBeNull();click('#undo');expect(document.querySelector('[data-node-id="fetch"]')).not.toBeNull();click('#redo');expect(document.querySelector('[data-node-id="fetch"]')).toBeNull();
});
it.each(['veto','reject','defer'])('does not delete by keyboard when %s',async decision=>{
 const {click,wait}=await setup();click('[data-node-id="fetch"]');const node=document.querySelector<HTMLElement>('[data-node-id="fetch"]')!;node.focus();
 if(decision==='veto') document.querySelector<HTMLInputElement>('#confirm-cut')!.checked=false;else document.querySelector<HTMLSelectElement>('#decision')!.value=decision;
 node.dispatchEvent(new KeyboardEvent('keydown',{key:'Delete',code:'Delete',bubbles:true,cancelable:true}));await wait(`Delete: ${decision==='veto'?'cancelled':decision==='reject'?'cancelled':'proposed'}`);expect(document.querySelector('[data-node-id="fetch"]')).not.toBeNull();
});
it('does not repeat keyboard deletion or intercept a text field',async()=>{
 const {click}=await setup();click('[data-node-id="fetch"]');const node=document.querySelector<HTMLElement>('[data-node-id="fetch"]')!;node.focus();
 node.dispatchEvent(new KeyboardEvent('keydown',{key:'Delete',code:'Delete',repeat:true,bubbles:true,cancelable:true}));await Promise.resolve();expect(document.querySelector('[data-node-id="fetch"]')).not.toBeNull();
 const input=document.createElement('input');node.append(input);input.focus();const event=new KeyboardEvent('keydown',{key:'Delete',code:'Delete',bubbles:true,cancelable:true});input.dispatchEvent(event);await Promise.resolve();expect(event.defaultPrevented).toBe(false);expect(document.querySelector('[data-node-id="fetch"]')).not.toBeNull();
});
it('deletes a selected edge by keyboard and restores it on undo',async()=>{
 // Give nodes and handles a layout so the edge resolves and renders: a hidden (display: none) hit path cannot take focus.
 const rect=(x:number,y:number,width:number,height:number)=>({x,y,left:x,top:y,right:x+width,bottom:y+height,width,height,toJSON(){}});
 const layout=vi.spyOn(HTMLElement.prototype,'getBoundingClientRect').mockImplementation(function(this:HTMLElement){
  const node=this.closest<HTMLElement>('[data-node-id]'); if(!node) return rect(0,0,800,500);
  const x=Number.parseFloat(node.style.left)||0, y=Number.parseFloat(node.style.top)||0;
  return this.dataset.handleKind ? rect(x+(this.dataset.handleKind==='source'?100:0),y+15,10,10) : rect(x,y,100,40);
 });
 try {
 const {click,wait}=await setup();click('[data-edge-hit="fetch-process"]');const edge=document.querySelector<HTMLElement>('[data-edge-hit="fetch-process"]')!;edge.focus();edge.dispatchEvent(new KeyboardEvent('keydown',{key:'Delete',code:'Delete',bubbles:true,cancelable:true}));await wait('Delete: committed');expect(document.querySelector('[data-edge-hit="fetch-process"]')).toBeNull();click('#undo');expect(document.querySelector('[data-edge-hit="fetch-process"]')).not.toBeNull();
 } finally { layout.mockRestore(); }
});
it('undoes and redoes an insertion with keyboard shortcuts inside the canvas',async()=>{
 const {click,status}=await setup();click('#insert');expect(document.querySelector('[data-node-id^="added-"]')).not.toBeNull();const root=document.querySelector<HTMLElement>('.graphkit-canvas')!;root.focus();
 const undo=new KeyboardEvent('keydown',{key:'z',ctrlKey:true,bubbles:true,cancelable:true});root.dispatchEvent(undo);expect(undo.defaultPrevented).toBe(true);expect(status()).toContain('Undo: committed');expect(document.querySelector('[data-node-id^="added-"]')).toBeNull();
 const redo=new KeyboardEvent('keydown',{key:'Z',ctrlKey:true,shiftKey:true,bubbles:true,cancelable:true});root.dispatchEvent(redo);expect(redo.defaultPrevented).toBe(true);expect(status()).toContain('Redo: committed');expect(document.querySelector('[data-node-id^="added-"]')).not.toBeNull();
});
it('redoes with Ctrl+Y while leaving editable and cancelled events to the host', async () => {
 const {click,status}=await setup(); click('#insert'); const root=document.querySelector<HTMLElement>('.graphkit-canvas')!; root.focus();
 root.dispatchEvent(new KeyboardEvent('keydown',{key:'z',ctrlKey:true,bubbles:true,cancelable:true}));
 const input=document.createElement('input');root.append(input); const editable=new KeyboardEvent('keydown',{key:'y',ctrlKey:true,bubbles:true,cancelable:true});input.dispatchEvent(editable);expect(editable.defaultPrevented).toBe(false);expect(document.querySelector('[data-node-id^="added-"]')).toBeNull();
 const cancelled=new KeyboardEvent('keydown',{key:'y',ctrlKey:true,bubbles:true,cancelable:true});cancelled.preventDefault();root.dispatchEvent(cancelled);expect(document.querySelector('[data-node-id^="added-"]')).toBeNull();
 const outside=document.createElement('button');root.parentElement!.append(outside);const hostEvent=new KeyboardEvent('keydown',{key:'y',ctrlKey:true,bubbles:true,cancelable:true});outside.dispatchEvent(hostEvent);expect(hostEvent.defaultPrevented).toBe(false);expect(document.querySelector('[data-node-id^="added-"]')).toBeNull();
 const redo=new KeyboardEvent('keydown',{key:'y',ctrlKey:true,bubbles:true,cancelable:true});root.dispatchEvent(redo);expect(redo.defaultPrevented).toBe(true);expect(status()).toContain('Redo: committed');expect(document.querySelector('[data-node-id^="added-"]')).not.toBeNull();
});
it('leaves undo shortcuts to editors, cancelled events, composition and repeated keys',async()=>{
 const {click}=await setup();click('#insert');const root=document.querySelector<HTMLElement>('.graphkit-canvas')!;const node=document.querySelector<HTMLElement>('[data-node-id="fetch"]')!;const input=document.createElement('input');node.append(input);input.focus();
 for(const [target,init] of [[input,{}],[root,{isComposing:true}],[root,{repeat:true}]] as const){const event=new KeyboardEvent('keydown',{key:'z',ctrlKey:true,bubbles:true,composed:true,cancelable:true,...init});target.dispatchEvent(event);expect(event.defaultPrevented).toBe(false);expect(document.querySelector('[data-node-id^="added-"]')).not.toBeNull();}
 root.focus();const cancelled=new KeyboardEvent('keydown',{key:'z',ctrlKey:true,bubbles:true,cancelable:true});cancelled.preventDefault();root.dispatchEvent(cancelled);expect(document.querySelector('[data-node-id^="added-"]')).not.toBeNull();
});
it.each(['reject','defer'])('honors host %s during keyboard undo',async decision=>{
 const {click,status}=await setup();click('#insert');document.querySelector<HTMLSelectElement>('#decision')!.value=decision;const root=document.querySelector<HTMLElement>('.graphkit-canvas')!;root.focus();root.dispatchEvent(new KeyboardEvent('keydown',{key:'z',metaKey:true,bubbles:true,cancelable:true}));expect(status()).toContain(`Undo: ${decision==='reject'?'cancelled':'proposed'}`);expect(document.querySelector('[data-node-id^="added-"]')).not.toBeNull();
});

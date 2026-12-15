// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

it('opens host-rendered details, updates the node and closes when it is removed', () => {
  const host=document.createElement('div');document.body.append(host);const dispose=vi.fn();
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0}}],edges:[]},{panel:{mount(container,node){container.textContent=node.label;return{update(next){container.textContent=next.label;},destroy:dispose};}}});
  expect(canvas.openPanel('a')).toBe(true);expect(host.querySelector('[data-workflow-detail-content]')?.textContent).toBe('A');
  canvas.graphState.updateNode('a',{label:'Updated'});expect(host.querySelector('[data-workflow-detail-content]')?.textContent).toBe('Updated');canvas.graphState.removeNode('a');
  expect(host.querySelector<HTMLElement>('[data-workflow-detail-panel]')?.hidden).toBe(true);expect(dispose).toHaveBeenCalledOnce();canvas.destroy();host.remove();
});

it('proposes panel selection to a controlled host until it is synced', () => {
  const host=document.createElement('div');document.body.append(host);const changes:string[]=[];
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0}}],edges:[]},{panel:{controlled:true,onNodeChange:node=>changes.push(node?.id??'closed'),mount(){return{update(){},destroy(){}};}}});
  expect(canvas.openPanel('a')).toBe(true);expect(changes).toEqual(['a']);expect(host.querySelector<HTMLElement>('[data-workflow-detail-panel]')?.hidden).toBe(true);
  expect(canvas.syncPanel('a')).toBe(true);expect(host.querySelector<HTMLElement>('[data-workflow-detail-panel]')?.hidden).toBe(false);canvas.destroy();host.remove();
});

it('hides and restores the panel without losing its host-owned selected node', () => {
  const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0}}],edges:[]},{panel:{mount(container,node){container.textContent=node.label;return{update(){},destroy(){}};}}});
  canvas.openPanel('a');canvas.setComposition({panel:{visible:false}});expect(host.querySelector('[data-workflow-detail-panel]')?.closest('[hidden]')).not.toBeNull();expect(canvas.openPanel('a')).toBe(false);
  canvas.setComposition({panel:{visible:true}});expect(host.querySelector('[data-workflow-detail-panel]')?.closest('[hidden]')).toBeNull();expect(host.querySelector('[data-workflow-detail-content]')?.textContent).toBe('A');canvas.destroy();host.remove();
});

it('opens on a plain committed selection, follows deselection, and ignores modified clicks', () => {
  const host = document.createElement('div'); document.body.append(host); const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 200, y: 0 } }], edges: [] }, { panel: { mount(container, node) { container.textContent = node.label; return { update(next) { container.textContent = next.label; }, destroy() {} }; } } });
  const a = host.querySelector<HTMLElement>('[data-node-id="a"]')!; const b = host.querySelector<HTMLElement>('[data-node-id="b"]')!; a.click(); expect(host.querySelector('[data-workflow-detail-content]')?.textContent).toBe('A');
  b.dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true })); expect(host.querySelector('[data-workflow-detail-content]')?.textContent).toBe('A');
  expect(canvas.getSelectedNodes().map(node => node.id)).toEqual(['a', 'b']); canvas.graphState.updateNode('a', { selected: false }); expect(canvas.getSelectedNodes().map(node => node.id)).toEqual(['b']); expect(host.querySelector('[data-workflow-detail-content]')?.textContent).toBe('B'); canvas.graphState.updateNode('b', { selected: false }); expect(host.querySelector<HTMLElement>('[data-workflow-detail-panel]')?.hidden).toBe(true); canvas.destroy(); host.remove();
});
it('does not open a panel for a deferred controlled graph selection', () => {
  const host = document.createElement('div'); document.body.append(host); const proposals = vi.fn(); const panelChange = vi.fn(); const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }], edges: [] }, { controlled: { nodes: true }, onChange: proposals, panel: { onNodeChange: panelChange, mount() { return { update() {}, destroy() {} }; } } });
  host.querySelector<HTMLElement>('[data-node-id="a"]')!.click(); expect(proposals).toHaveBeenCalled(); expect(panelChange).not.toHaveBeenCalled(); expect(host.querySelector<HTMLElement>('[data-workflow-detail-panel]')?.hidden).toBe(true); expect(canvas.openPanel('a')).toBe(false); canvas.destroy(); host.remove();
});
it('opens programmatically with selection and gives focus to the panel on Enter', () => {
  const host = document.createElement('div'); document.body.append(host); const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }], edges: [] }, { panel: { mount(container) { container.textContent = 'details'; return { update() {}, destroy() {} }; } } });
  expect(canvas.openPanel('a')).toBe(true); expect(canvas.getSelectedNodes().map(node => node.id)).toEqual(['a']); canvas.openPanel(null); const node = host.querySelector<HTMLElement>('[data-node-id="a"]')!; node.focus(); node.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); expect(document.activeElement).toBe(host.querySelector('[data-workflow-detail-panel]')); canvas.destroy(); host.remove();
});

it('forwards node-specific detail header look and icon lifecycle through canvas options', () => {
  const host=document.createElement('div');document.body.append(host);const disposed=vi.fn();
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'Orders',position:{x:0,y:0}}],edges:[]},{panel:{
    mount(){return {update(){},destroy(){}};},headerLook:node=>({title:node.label,kindLabel:'Task',tone:'blue'}),
    headerIcon(container,node){container.textContent=node.id;return {dispose:disposed};},
  }});
  try {expect(canvas.openPanel('a')).toBe(true);const panel=host.querySelector<HTMLElement>('[data-workflow-detail-panel]')!;expect(panel.querySelector('strong')?.textContent).toBe('Orders');expect(panel.querySelector('[data-workflow-detail-kind]')?.textContent).toBe('Task');expect(panel.querySelector('[data-workflow-detail-icon]')?.textContent).toBe('a');canvas.openPanel(null);expect(disposed).toHaveBeenCalled();}
  finally {canvas.destroy();host.remove();}
});

it('remounts panel forms when selection moves between nodes and retains same-node updates', () => {
  const host=document.createElement('div');document.body.append(host);const mounts:string[]=[];const destroyed:string[]=[];
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0}},{id:'b',label:'B',position:{x:100,y:0}}],edges:[]},{panel:{mount(container,node){mounts.push(node.id);const input=document.createElement('input');input.value=node.label;container.append(input);return {update(){},destroy(){destroyed.push(node.id);}};}}});
  try {expect(canvas.openPanel('a')).toBe(true);const first=host.querySelector<HTMLInputElement>('[data-workflow-detail-content] input')!;first.value='unsaved';canvas.graphState.updateNode('a',{label:'A2'});expect(host.querySelector('[data-workflow-detail-content] input')).toBe(first);
    expect(canvas.openPanel('b')).toBe(true);expect(host.querySelector<HTMLInputElement>('[data-workflow-detail-content] input')?.value).toBe('B');expect(mounts).toEqual(['a','b']);expect(destroyed).toEqual(['a']);}
  finally {canvas.destroy();host.remove();}
});

it('lets a detail form close without clearing the graph selection', () => {
  const host=document.createElement('div');document.body.append(host);let closeForm:()=>void=()=>{};
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0}}],edges:[]},{panel:{mount(_container,_node,form){closeForm=form.close;return {update(){},destroy(){}};}}});
  try {expect(canvas.openPanel('a')).toBe(true);closeForm();expect(host.querySelector<HTMLElement>('[data-workflow-detail-panel]')!.hidden).toBe(true);expect(canvas.graphState.getNode('a')?.selected).toBe(true);}
  finally {canvas.destroy();host.remove();}
});

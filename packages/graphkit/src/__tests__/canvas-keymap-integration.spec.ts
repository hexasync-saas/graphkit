// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

it.each([true, false])('navigates through an unselectable node (focusable=%s) without selecting it', focusable => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, selected: true }, { id: 'b', label: 'B', position: { x: 200, y: 0 }, selectable: false, focusable }, { id: 'c', label: 'C', position: { x: 400, y: 0 } }], edges: [{ id: 'ab', source: 'a', target: 'b' }, { id: 'bc', source: 'b', target: 'c' }] });
  try {
    const a = host.querySelector<HTMLElement>('[data-node-id=a]')!; a.focus();
    const next = () => (document.activeElement as HTMLElement).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    next(); expect(canvas.getSelectedNodes().map(node => node.id)).toEqual(['a']); expect(document.activeElement).toBe(host.querySelector(`[data-node-id=${focusable ? 'b' : 'a'}]`));
    const graph = canvas.getSnapshot(); graph.nodes.find(node => node.id === 'b')!.data = { changed: true }; canvas.setGraph(graph);
    next(); expect(canvas.getSelectedNodes().map(node => node.id)).toEqual(['c']); expect(document.activeElement).toBe(host.querySelector('[data-node-id=c]'));
  } finally { canvas.destroy(); host.remove(); }
});

it('invalidates a virtual unselectable cursor when the host changes its policy', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, selected: true }, { id: 'b', label: 'B', position: { x: 200, y: 0 }, selectable: false, focusable: false }, { id: 'c', label: 'C', position: { x: 400, y: 0 } }], edges: [{ id: 'ab', source: 'a', target: 'b' }, { id: 'bc', source: 'b', target: 'c' }] });
  try {
    const a = host.querySelector<HTMLElement>('[data-node-id=a]')!; a.focus();
    const next = () => (document.activeElement as HTMLElement).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    next(); canvas.graphState.updateNode('b', { selectable: true }); canvas.graphState.updateNode('b', { selectable: false });
    next(); expect(canvas.getSelectedNodes().map(node => node.id)).toEqual(['a']);
    next(); expect(canvas.getSelectedNodes().map(node => node.id)).toEqual(['c']);
  } finally { canvas.destroy(); host.remove(); }
});

it('does not overwrite a reentrant navigation started by a node focus listener', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 50, selected: true }, { id: 'b', label: 'B', position: { x: 2000, y: 0 }, width: 100, height: 50, selectable: false }, { id: 'c', label: 'C', position: { x: 3000, y: 0 }, width: 100, height: 50, selectable: false, focusable: false }], edges: [{ id: 'ab', source: 'a', target: 'b' }, { id: 'bc', source: 'b', target: 'c' }] });
  try {
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; Object.defineProperties(root, { clientWidth: { value: 800 }, clientHeight: { value: 600 } });
    const a = host.querySelector<HTMLElement>('[data-node-id=a]')!; const b = host.querySelector<HTMLElement>('[data-node-id=b]')!;
    const down = (target: HTMLElement) => target.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    b.addEventListener('focus', () => down(b), { once: true }); a.focus(); down(a);
    expect(document.activeElement).toBe(b); expect(canvas.getSelectedNodes().map(node => node.id)).toEqual(['a']); expect(canvas.getViewport().x).toBe(-2650);
  } finally { canvas.destroy(); host.remove(); }
});

it('uses remapped canvas shortcuts only in the focused instance and preserves browser shortcuts', () => {
  const host=document.createElement('div');document.body.append(host);const graph={nodes:[{id:'a',label:'A',position:{x:0,y:0}},{id:'b',label:'B',position:{x:100,y:0}}],edges:[{id:'ab',source:'a',target:'b'}]};
  const first=createWorkflowCanvas(host,graph,{keymap:{next:'j'}});const second=createWorkflowCanvas(host,graph);const roots=host.querySelectorAll<HTMLElement>('.graphkit-canvas');
  const node=roots[0]!.querySelector<HTMLElement>('[data-node-id=a]')!;node.focus();node.dispatchEvent(new KeyboardEvent('keydown',{key:'j',bubbles:true,cancelable:true}));expect(document.activeElement).toBe(roots[0]!.querySelector('[data-node-id=b]'));
  first.setKeymap({next:null});node.focus();const disabled=new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true});node.dispatchEvent(disabled);expect(document.activeElement).toBe(node);expect(disabled.defaultPrevented).toBe(false);
  roots[0]!.focus();const browserKey=new KeyboardEvent('keydown',{key:'+',ctrlKey:true,bubbles:true,cancelable:true});roots[0]!.dispatchEvent(browserKey);expect(browserKey.defaultPrevented).toBe(false);expect(first.getViewport().zoom).toBe(1);expect(second.getViewport().zoom).toBe(1);
  first.destroy();second.destroy();host.remove();
});

it('remaps open, movement and trace actions without taking focus from the canvas', () => {
  const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0}},{id:'b',label:'B',position:{x:300,y:0}}],edges:[{id:'ab',source:'a',target:'b'}]},{keymap:{open:'s',moveRight:'d',traceOut:'t'}});
  const node=host.querySelector<HTMLElement>('[data-node-id=a]')!;node.focus();const key=(value:string)=>node.dispatchEvent(new KeyboardEvent('keydown',{key:value,bubbles:true,cancelable:true}));
  key('s');expect(canvas.getSelectedNodes().map(item=>item.id)).toEqual(['a']);key('d');expect(canvas.getSnapshot().nodes[0]!.position.x).toBe(20);
  key('t');expect(host.querySelector('[data-node-id=b]')?.getAttribute('data-traced')).toBe('true');canvas.destroy();host.remove();
});

it('retains trace depth across direction changes and toggling all', () => {
  const host=document.createElement('div');document.body.append(host);const nodes=['a','b','c','d','e'].map((id,i)=>({id,label:id,position:{x:i*200,y:0}}));
  const edges=nodes.slice(1).map((node,i)=>({id:`e${i}`,source:nodes[i]!.id,target:node.id}));const canvas=createWorkflowCanvas(host,{nodes,edges});
  const node=host.querySelector<HTMLElement>('[data-node-id=a]')!;node.focus();const key=(value:string)=>node.dispatchEvent(new KeyboardEvent('keydown',{key:value,bubbles:true,cancelable:true}));
  key('o');key(']');key(']');expect(host.querySelector('[data-node-id=e]')?.getAttribute('data-traced')).toBe('false');
  key('a');expect(host.querySelector('[data-node-id=e]')?.getAttribute('data-traced')).toBe('true');key('a');expect(host.querySelector('[data-node-id=e]')?.getAttribute('data-traced')).toBe('false');
  key('b');expect(host.querySelector('[data-node-id=d]')?.getAttribute('data-traced')).toBe('true');canvas.destroy();host.remove();
});

it('does not execute disabled open or movement shortcuts through legacy node handlers', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }], edges: [] }, { keymap: { open: null, moveRight: null } });
  const node = host.querySelector<HTMLElement>('[data-node-id=a]')!; node.focus();
  const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }); node.dispatchEvent(enter);
  expect(canvas.getSelectedNodes()).toHaveLength(0); expect(enter.defaultPrevented).toBe(false);
  node.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));
  const move = new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true, cancelable: true }); node.dispatchEvent(move);
  expect(canvas.getSnapshot().nodes[0]!.position.x).toBe(0); expect(move.defaultPrevented).toBe(false);
  canvas.destroy(); host.remove();
});


it('navigates graph branches with sibling wrap and remembers the selected branch', () => {
  const host=document.createElement('div');document.body.append(host);
  const nodes=['a','b','c','d'].map((id,i)=>({id,label:id,position:{x:i*200,y:0}}));
  const edges=[{id:'ab',source:'a',target:'b'},{id:'ac',source:'a',target:'c'},{id:'cd',source:'c',target:'d'}];
  const canvas=createWorkflowCanvas(host,{nodes,edges});
  const key=(id:string,value:string)=>{const node=host.querySelector<HTMLElement>(`[data-node-id=${id}]`)!;node.focus();node.dispatchEvent(new KeyboardEvent('keydown',{key:value,bubbles:true,cancelable:true}));};
  key('a','ArrowDown');expect(document.activeElement).toBe(host.querySelector('[data-node-id=b]'));
  key('b','ArrowRight');expect(document.activeElement).toBe(host.querySelector('[data-node-id=c]'));
  key('c','ArrowUp');key('a','ArrowDown');expect(document.activeElement).toBe(host.querySelector('[data-node-id=c]'));
  expect(canvas.getSelectedNodes().map(node=>node.id)).toEqual(['c']);canvas.destroy();host.remove();
});

it('reveals a keyboard-selected node outside the viewport without adding jump history', () => {
  const host=document.createElement('div');document.body.append(host);
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0},width:100,height:50},{id:'b',label:'B',position:{x:2000,y:0},width:100,height:50}],edges:[{id:'ab',source:'a',target:'b'}]});
  const root=host.querySelector<HTMLElement>('.graphkit-canvas')!;Object.defineProperties(root,{clientWidth:{value:800},clientHeight:{value:600}});
  const node=host.querySelector<HTMLElement>('[data-node-id=a]')!;node.focus();node.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true}));
  expect(canvas.getViewport().x).toBe(-1650);root.querySelector<HTMLButtonElement>('[aria-label="Back"]')!.click();expect(canvas.getViewport().x).toBe(-1650);
  canvas.destroy();host.remove();
});

it('shows current shortcuts in the help dialog and returns focus on close', () => {
  const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[],edges:[]},{keymap:{next:'j'}});
  const root=host.querySelector<HTMLElement>('.graphkit-canvas')!;root.focus();root.dispatchEvent(new KeyboardEvent('keydown',{key:'?',bubbles:true,cancelable:true}));
  const dialog=host.querySelector<HTMLElement>('[role=dialog]')!;expect(dialog.parentElement!.hidden).toBe(false);expect(dialog.textContent).toContain('jNext node');canvas.setKeymap({next:null});expect(dialog.textContent).not.toContain('Next node');
  dialog.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));expect(dialog.parentElement!.hidden).toBe(true);expect(document.activeElement).toBe(root);canvas.destroy();host.remove();
});

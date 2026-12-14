// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvas, type WorkflowCanvasCommand } from '../canvas.js';

it.each(['managed', 'controlled'] as const)('navigates through a nonfocusable node in %s mode without focusing it', mode => {
  const host = document.createElement('div'); document.body.append(host);
  const graph = { nodes: [{ id:'a', label:'A', position:{x:0,y:0}, selected:true }, { id:'b',label:'B',position:{x:200,y:0},focusable:false }, { id:'c',label:'C',position:{x:400,y:0} }], edges:[{id:'ab',source:'a',target:'b'},{id:'bc',source:'b',target:'c'}] };
  let accept = mode === 'managed'; let canvas: WorkflowCanvas;
  canvas = createWorkflowCanvas(host, graph, { controlled: {nodes: mode === 'controlled'}, onChange: next => { if (mode === 'controlled' && accept) canvas.graphState.sync(next); } });
  const a=host.querySelector<HTMLElement>('[data-node-id=a]')!, b=host.querySelector<HTMLElement>('[data-node-id=b]')!, c=host.querySelector<HTMLElement>('[data-node-id=c]')!;
  const press=(key:string)=>document.activeElement!.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));
  const commands: WorkflowCanvasCommand[]=[];canvas.on('command',event=>commands.push(event));a.focus();
  if(mode==='controlled'){press('ArrowDown');expect(canvas.getSelectedNodes().map(n=>n.id)).toEqual(['a']);expect(document.activeElement).toBe(a);accept=true;}
  press('ArrowDown');expect(canvas.getSelectedNodes().map(n=>n.id)).toEqual(['b']);expect(document.activeElement).toBe(a);expect(b.getAttribute('aria-selected')).toBe('true');expect(host.querySelector('[aria-live=assertive]')?.textContent).toContain('B');
  press('Enter');expect(commands.at(-1)).toEqual({action:'open',nodeId:'b'});
  press('ArrowDown');expect(canvas.getSelectedNodes().map(n=>n.id)).toEqual(['c']);expect(document.activeElement).toBe(c);
  a.focus();press('ArrowDown');expect(canvas.getSelectedNodes().map(n=>n.id)).toEqual(['b']);
  canvas.destroy();host.remove();
});

it('does not override focus moved by the host during selection', () => {
  const host=document.createElement('div');const outside=document.createElement('button');document.body.append(host,outside);
  let redirect=false;
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0},selected:true},{id:'b',label:'B',position:{x:200,y:0},focusable:false}],edges:[{id:'ab',source:'a',target:'b'}]}, {onChange:()=>{if(redirect)outside.focus();}});
  const a=host.querySelector<HTMLElement>('[data-node-id=a]')!;a.focus();redirect=true;
  a.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true}));
  expect(canvas.getSelectedNodes().map(node=>node.id)).toEqual(['b']);expect(document.activeElement).toBe(outside);
  expect(host.querySelector('[aria-live=assertive]')?.textContent).not.toContain('B');
  canvas.destroy();host.remove();outside.remove();
});

it('waits for a matching controlled selection before using the navigation cursor', () => {
  const host=document.createElement('div');document.body.append(host);const proposals: ReturnType<WorkflowCanvas['getSnapshot']>[]=[];
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0},selected:true},{id:'b',label:'B',position:{x:200,y:0},focusable:false},{id:'c',label:'C',position:{x:400,y:0}}],edges:[{id:'ab',source:'a',target:'b'},{id:'bc',source:'b',target:'c'}]}, {controlled:{nodes:true},onChange:next=>{proposals.push(next);}});
  const a=host.querySelector<HTMLElement>('[data-node-id=a]')!;a.focus();const down=()=>a.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true}));
  down();expect(proposals.at(-1)?.nodes.filter(n=>n.selected).map(n=>n.id)).toEqual(['b']);canvas.graphState.sync({nodes:[...proposals.at(-1)!.nodes],edges:[...proposals.at(-1)!.edges]});down();expect(proposals.at(-1)?.nodes.filter(n=>n.selected).map(n=>n.id)).toEqual(['c']);
  canvas.destroy();host.remove();
});

it('does not advance the cursor when a selected target proposal is rejected', () => {
  const host=document.createElement('div');document.body.append(host);const commands: WorkflowCanvasCommand[]=[];
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0},selected:true},{id:'b',label:'B',position:{x:200,y:0},selected:true,focusable:false}],edges:[{id:'ab',source:'a',target:'b'}]}, {controlled:{nodes:true},onChange:()=>false});
  canvas.on('command',event=>commands.push(event));const a=host.querySelector<HTMLElement>('[data-node-id=a]')!;a.focus();
  a.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true}));a.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
  expect(commands.at(-1)).toEqual({action:'open',nodeId:'a'});canvas.destroy();host.remove();
});

it.each(['focus', 'graph'] as const)('drops a deferred navigation when %s changes', reason => {
  const host=document.createElement('div');const outside=document.createElement('button');document.body.append(host,outside);const proposals: ReturnType<WorkflowCanvas['getSnapshot']>[]=[];
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0},selected:true},{id:'b',label:'B',position:{x:200,y:0},focusable:false},{id:'c',label:'C',position:{x:400,y:0}}],edges:[{id:'ab',source:'a',target:'b'},{id:'bc',source:'b',target:'c'}]}, {controlled:{nodes:true},onChange:next=>{proposals.push(next);}});
  const a=host.querySelector<HTMLElement>('[data-node-id=a]')!;a.focus();a.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true}));const deferred=proposals.at(-1)!;
  if(reason==='focus')outside.focus();else canvas.graphState.sync({nodes:deferred.nodes.map(node=>node.id==='c'?{...node,hidden:true}:{...node,selected:node.id==='a'}),edges:[...deferred.edges]});
  canvas.graphState.sync({nodes:[...deferred.nodes],edges:[...deferred.edges]});a.focus();const commands:WorkflowCanvasCommand[]=[];canvas.on('command',event=>commands.push(event));a.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));expect(commands.at(-1)).toEqual({action:'open',nodeId:'a'});
  canvas.destroy();host.remove();outside.remove();
});

it.each(['managed','controlled'] as const)('keeps source selection when navigating to an already selected node in %s mode', mode => {
  for (const focusable of [true,false]) {
    const host=document.createElement('div');document.body.append(host);const commands:WorkflowCanvasCommand[]=[];
    const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0},selected:true},{id:'b',label:'B',position:{x:200,y:0},selected:true,focusable}],edges:[{id:'ab',source:'a',target:'b'}]}, {sourceSelection:{},controlled:{nodes:mode==='controlled'}});
    canvas.on('command',event=>commands.push(event));const a=host.querySelector<HTMLElement>('[data-node-id=a]')!,b=host.querySelector<HTMLElement>('[data-node-id=b]')!;a.focus();
    a.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true}));expect(canvas.getSelectedNodes().map(n=>n.id)).toEqual(['a','b']);expect(document.activeElement).toBe(focusable?b:a);
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));expect(commands.at(-1)).toEqual({action:'open',nodeId:'b'});
    canvas.destroy();host.remove();
  }
});

it('accepts a controlled selection alongside an unrelated label update', () => {
  const host=document.createElement('div');document.body.append(host);let canvas:WorkflowCanvas;
  canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0},selected:true},{id:'b',label:'B',position:{x:200,y:0},focusable:false},{id:'c',label:'C',position:{x:400,y:0}}],edges:[{id:'ab',source:'a',target:'b'},{id:'bc',source:'b',target:'c'}]}, {controlled:{nodes:true},onChange:next=>{canvas.graphState.sync({nodes:next.nodes.map(node=>node.id==='c'?{...node,label:'Updated'}:node),edges:[...next.edges]});}});
  const a=host.querySelector<HTMLElement>('[data-node-id=a]')!;a.focus();const down=()=>document.activeElement!.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true}));down();expect(canvas.getSelectedNodes().map(n=>n.id)).toEqual(['b']);down();expect(canvas.getSelectedNodes().map(n=>n.id)).toEqual(['c']);
  canvas.destroy();host.remove();
});

it('follows a deferred host acceptance of an unmanaged source selection', () => {
  const host=document.createElement('div');document.body.append(host);let notified=0;
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0},selected:true},{id:'b',label:'B',position:{x:200,y:0},focusable:false},{id:'c',label:'C',position:{x:400,y:0}}],edges:[{id:'ab',source:'a',target:'b'},{id:'bc',source:'b',target:'c'}]}, {sourceSelection:{managed:{nodes:false},onNodesChange:()=>{notified++;}}});
  const a=host.querySelector<HTMLElement>('[data-node-id=a]')!;a.focus();const down=()=>document.activeElement!.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true}));down();expect(notified).toBe(1);
  const graph=canvas.getSnapshot();canvas.graphState.sync({nodes:graph.nodes.map(node=>({...node,selected:node.id==='b'})),edges:[...graph.edges]});down();expect(notified).toBe(2);
  canvas.destroy();host.remove();
});

it('does not retain a pending cursor for an unmanaged source selection with no listener', () => {
  const host=document.createElement('div');document.body.append(host);const commands:WorkflowCanvasCommand[]=[];
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0},selected:true},{id:'b',label:'B',position:{x:200,y:0},focusable:false}],edges:[{id:'ab',source:'a',target:'b'}]}, {sourceSelection:{managed:{nodes:false}}});
  canvas.on('command',event=>commands.push(event));const a=host.querySelector<HTMLElement>('[data-node-id=a]')!;a.focus();a.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true}));
  const graph=canvas.getSnapshot();canvas.graphState.sync({nodes:graph.nodes.map(node=>({...node,selected:node.id==='b'})),edges:[...graph.edges]});a.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));expect(commands.at(-1)).toEqual({action:'open',nodeId:'a'});
  canvas.destroy();host.remove();
});

it('uses the canvas-owned node wrapper for keyboard commands from custom content', () => {
  const host=document.createElement('div');document.body.append(host);const commands:WorkflowCanvasCommand[]=[];
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0}},{id:'b',label:'B',position:{x:200,y:0}}],edges:[]});canvas.on('command',event=>commands.push(event));
  const node=host.querySelector<HTMLElement>('[data-node-id=a]')!;const child=document.createElement('div');child.tabIndex=0;child.dataset.nodeId='b';node.append(child);child.focus();child.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,composed:true,cancelable:true}));expect(commands.at(-1)).toEqual({action:'open',nodeId:'a'});
  const shadowHost=document.createElement('span');node.append(shadowHost);const shadow=shadowHost.attachShadow({mode:'open'});const inner=document.createElement('div');inner.tabIndex=0;inner.dataset.nodeId='b';shadow.append(inner);inner.focus();inner.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,composed:true,cancelable:true}));expect(commands.at(-1)).toEqual({action:'open',nodeId:'a'});
  canvas.destroy();host.remove();
});

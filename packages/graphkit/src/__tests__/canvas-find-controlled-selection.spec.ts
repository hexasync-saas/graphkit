// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';
it.each(['accept','reject','defer'] as const)('find visible node respects controlled host %s selection',decision=>{
  const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'Alpha',position:{x:0,y:0},width:40,height:40},{id:'b',label:'Beta',position:{x:300,y:0},width:40,height:40}],edges:[]},{controlled:{nodes:true},jumps:false});const proposals:unknown[]=[];
  const off=canvas.graphState.subscribeProposals(event=>{if(event.collection!=='nodes')return;proposals.push(event.changes);if(decision==='accept'){const graph=canvas.getSnapshot();canvas.setGraph({...graph,nodes:graph.nodes.map(node=>({...node,selected:node.id==='b'}))});}});
  try{canvas.setFindOpen(true);const input=host.querySelector<HTMLInputElement>('[data-workflow-find] input')!;input.value='Beta';input.dispatchEvent(new Event('input',{bubbles:true}));const before=canvas.getViewport();input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
    expect(proposals).toHaveLength(1);expect(canvas.getSelectedNodes().map(node=>node.id)).toEqual(decision==='accept'?['b']:[]);expect(host.querySelector<HTMLElement>('[data-workflow-find]')!.hidden).toBe(decision==='accept');
    if(decision!=='accept'){expect(document.activeElement).toBe(input);expect(canvas.getViewport()).toEqual(before);}
  }finally{off();canvas.destroy();host.remove();}
});
it('focuses an already selected result without issuing a second selection proposal',()=>{
  const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[{id:'b',label:'Beta',position:{x:0,y:0},selected:true}],edges:[]},{controlled:{nodes:true}});const proposals:unknown[]=[];const off=canvas.graphState.subscribeProposals(event=>proposals.push(event));
  try{canvas.setFindOpen(true);const input=host.querySelector<HTMLInputElement>('[data-workflow-find] input')!;input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));expect(proposals).toEqual([]);expect(host.querySelector<HTMLElement>('[data-workflow-find]')!.hidden).toBe(true);expect(document.activeElement).toBe(host.querySelector('[data-node-id=b]'));}finally{off();canvas.destroy();host.remove();}
});
it.each(['close','remove'] as const)('does not focus when selection callback synchronously %s the pending result',action=>{
  const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[{id:'b',label:'Beta',position:{x:0,y:0}}],edges:[]},{controlled:{nodes:true}});const off=canvas.graphState.subscribeProposals(()=>{if(action==='close')canvas.setFindOpen(false);else canvas.setGraph({nodes:[],edges:[]});});
  try{canvas.setFindOpen(true);const input=host.querySelector<HTMLInputElement>('[data-workflow-find] input')!;const before=canvas.getViewport();input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));expect(canvas.getViewport()).toEqual(before);expect(document.activeElement).not.toBe(host.querySelector('[data-node-id=b]'));}finally{off();canvas.destroy();host.remove();}
});

it.each(['node', 'global', 'controlled'] as const)('find focuses an unselectable node without proposing or changing selection (%s)', mode => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'First', position: { x: 0, y: 0 }, selected: true },
    { id: 'b', label: 'Locked', position: { x: 300, y: 0 }, ...(mode !== 'global' ? { selectable: false } : {}) },
  ], edges: [] }, { controlled: { nodes: mode === 'controlled' }, interaction: { elementsSelectable: mode !== 'global' }, jumps: false });
  const proposals: unknown[] = []; const off = canvas.graphState.subscribeProposals(event => { if (event.collection === 'nodes') proposals.push(event.changes); });
  try {
    canvas.setFindOpen(true); const input = host.querySelector<HTMLInputElement>('[data-workflow-find] input')!;
    input.value = 'Locked'; input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(proposals).toEqual([]); expect(canvas.getSelectedNodes().map(node => node.id)).toEqual(['a']);
    expect(host.querySelector<HTMLElement>('[data-workflow-find]')!.hidden).toBe(true);
    expect(document.activeElement).toBe(host.querySelector('[data-node-id=b]'));
  } finally { off(); canvas.destroy(); host.remove(); }
});

it('uses a virtual find cursor for an unselectable nonfocusable node without changing public focusNode', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'Locked', position: { x: 0, y: 0 }, selectable: false, focusable: false },
    { id: 'b', label: 'Next', position: { x: 200, y: 0 } },
  ], edges: [{ id: 'ab', source: 'a', target: 'b' }] }, { jumps: false });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
  try {
    canvas.setFindOpen(true); const input = host.querySelector<HTMLInputElement>('[data-workflow-find] input')!;
    input.value = 'Locked'; input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(canvas.getSelectedNodes()).toEqual([]); expect(document.activeElement).toBe(root);
    root.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    expect(canvas.getSelectedNodes().map(node => node.id)).toEqual(['b']);
    expect(canvas.focusNode('a')).toBe(true); expect(document.activeElement).toBe(host.querySelector('[data-node-id=a]'));
  } finally { canvas.destroy(); host.remove(); }
});

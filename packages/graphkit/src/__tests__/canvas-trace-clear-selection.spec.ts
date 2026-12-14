// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';
const graph = () => ({nodes:[{id:'a',label:'A',position:{x:0,y:0},selectable:true,selected:true},{id:'b',label:'B',position:{x:200,y:0},selectable:true}],edges:[{id:'e',source:'a',target:'b'}]});
it('trace clear deselects explicitly selectable nodes when global selection is disabled',()=>{
  const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,graph(),{elementsSelectable:false,jumps:false});
  try{canvas.trace('a',{direction:'out',depth:1});host.querySelector<HTMLButtonElement>('[data-trace-clear]')!.click();expect(canvas.getSelectedNodes()).toEqual([]);expect(host.querySelector('[data-node-id=a]')?.getAttribute('aria-selected')).toBe('false');expect(host.querySelector<HTMLElement>('[data-workflow-trace]')?.hidden).toBe(true);}finally{canvas.destroy();host.remove();}
});
it.each(['accept','reject','defer'] as const)('trace clear proposes controlled deselection and respects host %s',decision=>{
  const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,graph(),{elementsSelectable:false,controlled:{nodes:true},jumps:false});const proposals:unknown[]=[];
  const off=canvas.graphState.subscribeProposals(event=>{if(event.collection!=='nodes')return;proposals.push(event.changes);if(decision==='accept'){const current=canvas.getSnapshot();canvas.setGraph({...current,nodes:current.nodes.map(node=>({...node,selected:false}))});}});
  try{canvas.trace('a',{direction:'out',depth:1});host.querySelector<HTMLButtonElement>('[data-trace-clear]')!.click();expect(proposals).toEqual([[{type:'select',id:'a',selected:false}]]);expect(canvas.getSelectedNodes().map(node=>node.id)).toEqual(decision==='accept'?[]:['a']);
    if(decision==='defer'){const current=canvas.getSnapshot();canvas.setGraph({...current,nodes:current.nodes.map(node=>({...node,selected:false}))});expect(canvas.getSelectedNodes()).toEqual([]);}
  }finally{off();canvas.destroy();host.remove();}
});

it.each([[false, false], [true, false], [false, true], [true, true]])('Escape clears node and edge selection with selection disabled (controlled=%s, source=%s)', (controlled, source) => {
  const host = document.createElement('div'); document.body.append(host);
  const base = graph(); const initial = { ...base, edges: base.edges.map(edge => ({ ...edge, selected: true })) };
  const canvas = createWorkflowCanvas(host, initial, { elementsSelectable: false, controlled: { nodes: controlled, edges: controlled }, jumps: false, ...(source ? { sourceSelection: {} } : {}) });
  const proposals: string[] = [];
  const off = canvas.graphState.subscribeProposals(event => { proposals.push(event.collection); });
  try {
    canvas.trace('a', { direction: 'out', depth: 1 });
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; root.focus();
    root.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(host.querySelector<HTMLElement>('[data-workflow-trace]')!.hidden).toBe(true);
    if (controlled) { expect(proposals).toContain('nodes'); expect(proposals).toContain('edges'); expect(canvas.getSelectedNodes()).toHaveLength(1); expect(canvas.getSelectedEdges()).toHaveLength(1); }
    else { expect(canvas.getSelectedNodes()).toHaveLength(0); expect(canvas.getSelectedEdges()).toHaveLength(0); }
  } finally { off(); canvas.destroy(); host.remove(); }
});

it('leaves host-cancelled Escape and selection unchanged', () => {
  const host = document.createElement('div'); document.body.append(host); const canvas = createWorkflowCanvas(host, graph(), { elementsSelectable: false, jumps: false });
  try {
    canvas.trace('a', { direction: 'out', depth: 1 });
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; root.focus();
    host.addEventListener('keydown', event => event.preventDefault(), { capture: true, once: true });
    root.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(canvas.getSelectedNodes()).toHaveLength(1); expect(host.querySelector<HTMLElement>('[data-workflow-trace]')!.hidden).toBe(false);
  } finally { canvas.destroy(); host.remove(); }
});

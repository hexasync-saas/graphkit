// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import * as traceQuery from '../graph-query.js';
import { createWorkflowCanvas } from '../index';

it('finds every matching node and focuses the requested result', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, {
    nodes: Array.from({ length: 35 }, (_, i) => ({ id: `step-${i}`, label: `Step ${i}`, position: { x: i * 200, y: 0 } })), edges: [],
  });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
  Object.defineProperties(root, { clientWidth: { value: 800 }, clientHeight: { value: 500 } });
  expect(canvas.search('step')).toHaveLength(35);
  const before = canvas.getViewport();
  expect(canvas.previewNode('step-34')).toBe(true);
  expect(host.querySelector('[data-node-id="step-34"]')?.getAttribute('data-previewed')).toBe('true');
  expect(canvas.getViewport()).toEqual(before);
  expect(host.querySelector('[data-node-id="step-34"]')?.getAttribute('aria-selected')).toBe('false');
  canvas.previewNode(null);
  expect(host.querySelector('[data-node-id="step-34"]')?.hasAttribute('data-previewed')).toBe(false);
  expect(canvas.focusNode('step-34')).toBe(true);
  expect(host.querySelector('[data-node-id="step-34"]')?.getAttribute('aria-selected')).toBe('true');
  expect(document.activeElement?.getAttribute('data-node-id')).toBe('step-34');
  expect(canvas.getViewport().x).toBeLessThan(0);
  root.querySelector<HTMLButtonElement>('[aria-label="Back"]')!.click();
  expect(canvas.getViewport()).toEqual(before);
  expect(canvas.focusNode('missing')).toBe(false);
  canvas.destroy(); host.remove();
});

it('highlights trace nodes and edges and refreshes trace when the graph changes', () => {
  const host = document.createElement('div'); document.body.append(host);
  const nodes = ['a', 'b', 'c'].map((id, i) => ({ id, label: id, position: { x: i * 200, y: 0 } }));
  const edges = [{ id: 'ab', source: 'a', target: 'b' }, { id: 'bc', source: 'b', target: 'c' }];
  const canvas = createWorkflowCanvas(host, { nodes, edges });
  const trace = canvas.trace('b', { direction: 'out', depth: 1 });
  expect([...trace!.nodes]).toEqual(['b', 'c']);
  expect(host.querySelector('[data-node-id="c"]')?.getAttribute('data-traced')).toBe('true');
  expect(host.querySelector('[data-edge-id="bc"]')?.getAttribute('data-traced')).toBe('true');
  expect(host.querySelector('[data-node-id="a"]')?.getAttribute('data-traced')).toBe('false');
  canvas.setGraph({ nodes, edges: [edges[0]!] });
  expect(host.querySelector('[data-node-id="c"]')?.getAttribute('data-traced')).toBe('false');
  canvas.clearTrace();
  expect(host.querySelector('[data-node-id="a"]')?.hasAttribute('data-traced')).toBe(false);
  canvas.destroy(); host.remove();
});

it('offers trace direction and depth controls and clears both trace and selection', () => {
  const host=document.createElement('div');document.body.append(host);
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0}},{id:'b',label:'B',position:{x:200,y:0}},{id:'c',label:'C',position:{x:400,y:0}}],edges:[{id:'ab',source:'a',target:'b'},{id:'bc',source:'b',target:'c'}]});
  canvas.focusNode('b');canvas.trace('b',{direction:'out',depth:1});const bar=host.querySelector<HTMLElement>('[data-workflow-trace]')!;expect(bar.hidden).toBe(false);
  bar.querySelector<HTMLButtonElement>('[data-trace-direction=in]')!.click();expect(host.querySelector('[data-node-id=a]')?.getAttribute('data-traced')).toBe('true');expect(host.querySelector('[data-node-id=c]')?.getAttribute('data-traced')).toBe('false');
  bar.querySelector<HTMLButtonElement>('[data-trace-clear]')!.click();expect(bar.hidden).toBe(true);expect(canvas.getSelectedNodes()).toEqual([]);canvas.destroy();host.remove();
});

// The DOM's canonical serialization of an authored shadow; engines differ on whether a zero blur is kept.
const shadow=(value:string)=>{const style=document.createElement('span').style;style.setProperty('box-shadow',value);return style.getPropertyValue('box-shadow');};
it('restores authored shadows after preview and respects host changes and selection', () => {
  const host=document.createElement('div');document.body.append(host);
  const canvas=createWorkflowCanvas(host,{nodes:[
    {id:'a',label:'A',position:{x:0,y:0},style:{boxShadow:'10px 0 0 red'}},
    {id:'b',label:'B',position:{x:200,y:0},style:{boxShadow:'5px 0 0 blue'}},
  ],edges:[]},{jumps:false});
  const a=host.querySelector<HTMLElement>('[data-node-id=a]')!,b=host.querySelector<HTMLElement>('[data-node-id=b]')!;
  canvas.previewNode('a');canvas.previewNode(null);expect(a.style.boxShadow).toBe(shadow('10px 0 0 red'));
  canvas.previewNode('a');canvas.graphState.updateNode('a',{style:{boxShadow:'12px 0 0 green'}});canvas.previewNode('b');expect(a.style.boxShadow).toBe(shadow('12px 0 0 green'));
  b.style.removeProperty('box-shadow');b.style.setProperty('box-shadow','2px 0 0 purple','important');canvas.previewNode(null);expect(b.style.boxShadow).toBe(shadow('2px 0 0 purple'));
  canvas.graphState.updateNode('a',{selected:true});canvas.previewNode('a');canvas.previewNode(null);expect(a.style.boxShadow).toBe(shadow('12px 0 0 green'));
  canvas.graphState.updateNode('a',{selected:false});canvas.previewNode('a');canvas.graphState.updateNode('a',{style:{}});canvas.previewNode(null);expect(a.style.boxShadow).toBe('');
  canvas.graphState.updateNode('b',{style:{}});b.style.boxShadow='2px 0 0 purple';canvas.previewNode('b');canvas.graphState.updateNode('b',{selected:true});canvas.graphState.updateNode('b',{selected:false});canvas.previewNode(null);expect(b.style.boxShadow).toBe(shadow('2px 0 0 purple'));
  canvas.previewNode('b');canvas.graphState.updateNode('b',{selected:true});canvas.previewNode(null);canvas.graphState.updateNode('b',{label:'Updated'});canvas.graphState.updateNode('b',{selected:false});expect(b.style.boxShadow).toBe(shadow('2px 0 0 purple'));
  canvas.previewNode('b');b.style.boxShadow='3px 0 0 orange';canvas.graphState.updateNode('b',{selected:true});canvas.graphState.updateNode('b',{selected:false});canvas.previewNode(null);expect(b.style.boxShadow).toBe(shadow('3px 0 0 orange'));
  canvas.destroy();host.remove();
});

it('uses the public trace path for opaque host data', () => {
  class HostData { value = 1; }
  const host=document.createElement('div'); document.body.append(host);
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0},data:new HostData()},{id:'b',label:'B',position:{x:200,y:0}}],edges:[{id:'ab',source:'a',target:'b'}]});
  const legacy = vi.spyOn(traceQuery,'traceNodes'); const fast = vi.spyOn(traceQuery,'traceNodesFromSafeSnapshot');
  try { canvas.trace('a',{direction:'out',depth:'all'}); expect(legacy).toHaveBeenCalled(); expect(fast).not.toHaveBeenCalled(); }
  finally { legacy.mockRestore(); fast.mockRestore(); canvas.destroy(); host.remove(); }
});

it('refreshes trace-all across graph changes and collapsed visibility', () => {
  const host=document.createElement('div'); document.body.append(host);
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'g',label:'G',position:{x:0,y:0},group:{expanded:true}},{id:'a',label:'A',parentId:'g',position:{x:0,y:0}},{id:'b',label:'B',position:{x:300,y:0}}],edges:[{id:'ab1',source:'a',target:'b'},{id:'ab2',source:'a',target:'b'},{id:'ba',source:'b',target:'a'}]});
  const fast = vi.spyOn(traceQuery,'traceNodesFromSafeSnapshot');
  const check = () => {
    const actual = canvas.trace('a',{direction:'out',depth:'all'});
    expect(fast).toHaveBeenCalled();
    fast.mockImplementation(traceQuery.traceNodes);
    const expected = canvas.trace('a',{direction:'out',depth:'all'});
    fast.mockRestore();
    expect(actual && [...actual.nodes].sort()).toEqual(expected && [...expected.nodes].sort());
    expect(actual && [...actual.edges].sort()).toEqual(expected && [...expected.edges].sort());
    return actual;
  };
  try {
    const first = check(); expect(first?.edges.has('ab2')).toBe(true);
    canvas.graphState.removeEdge('ab2');
    expect(canvas.trace('a',{direction:'out',depth:'all'})?.edges.has('ab2')).toBe(false);
    canvas.graphState.updateNode('g',{group:{expanded:false}});
    expect(canvas.trace('a',{direction:'out',depth:'all'})).toBeNull();
    canvas.graphState.updateNode('g',{group:{expanded:true}});
    expect(canvas.trace('a',{direction:'out',depth:'all'})?.edges.has('ab2')).toBe(false);
  } finally { canvas.destroy(); host.remove(); }
});

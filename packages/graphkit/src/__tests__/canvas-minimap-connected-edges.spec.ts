// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';
import { createWorkflowCanvasEvents } from '../canvas-events.js';
import { createWorkflowIncidentEdgeReader } from '../incident-edge-reader.js';

it('captures incident edges before notification and isolates listeners from each other and host mutations', () => {
  const root = document.createElement('div'); root.innerHTML = '<div class="graphkit-minimap"><svg><g data-minimap-node="a"><path/></g></svg></div>'; document.body.append(root);
  const node = { id: 'a' }; let edges = [{ id: 'in', source: 'b', target: 'a', data: { n: 1 } }, { id: 'loop', source: 'a', target: 'a', hidden: true, data: { n: 2 } }, { id: 'out', source: 'a', target: 'missing', data: { n: 3 } }];
  const getConnectedEdges = vi.fn(() => edges);
  const events = createWorkflowCanvasEvents<typeof node, typeof edges[number]>({ root, getNode: () => node, getEdge: () => undefined, getConnectedEdges });
  const seen: unknown[] = [];
  events.subscribe(event => { if (event.target.kind !== 'miniMapNode') return; seen.push(event.target.connectedEdges); edges = []; try { (event.target.connectedEdges[0]!.data as {n:number}).n = 99; } catch {} });
  events.subscribe(event => { if (event.target.kind === 'miniMapNode') seen.push(event.target.connectedEdges); });
  root.querySelector('path')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  expect(getConnectedEdges).toHaveBeenCalledOnce(); expect(seen).toHaveLength(2);
  expect((seen[1] as typeof edges).map(edge => edge.id)).toEqual(['in','loop','out']); expect((seen[1] as typeof edges)[0]!.data.n).toBe(1);
  expect(seen[0]).not.toBe(seen[1]); events.destroy(); root.remove();
});

it('indexes a safe graph revision in edge order and drops cached values after a change', () => {
  let revision = 1; let safe = true;
  let edges = [{id:'in',source:'b',target:'a',value:1},{id:'loop',source:'a',target:'a',value:2},{id:'unrelated',source:'b',target:'c',value:3},{id:'out',source:'a',target:'missing',value:4}];
  const read = vi.fn(() => edges.map(edge => ({ ...edge })));
  const incident = createWorkflowIncidentEdgeReader({ readEdges: read, revision: () => revision, canCache: () => safe });
  expect(incident('a').map(e => e.id)).toEqual(['in','loop','out']); incident('a'); expect(read).toHaveBeenCalledTimes(1);
  edges = [{id:'next',source:'a',target:'z',value:7}]; revision++; expect(incident('a').map(e => e.id)).toEqual(['next']); expect(read).toHaveBeenCalledTimes(2);
  safe = false; edges[0]!.value = 8; expect(incident('a')[0]!.value).toBe(8); edges[0]!.value = 9; expect(incident('a')[0]!.value).toBe(9); expect(read).toHaveBeenCalledTimes(4);
});

it('never reuses a snapshot when revision or safe provenance are unavailable', () => {
  let value = 1; const read = vi.fn(() => [{id:'x',source:'a',target:'b',value:value++}]);
  const withoutRevision = createWorkflowIncidentEdgeReader({readEdges:read,canCache:()=>true});
  expect(withoutRevision('a')[0]!.value).toBe(1); expect(withoutRevision('a')[0]!.value).toBe(2);
  const withoutProof = createWorkflowIncidentEdgeReader({readEdges:read,revision:()=>1});
  expect(withoutProof('a')[0]!.value).toBe(3); expect(withoutProof('a')[0]!.value).toBe(4);
});

it('uses committed graph order in canvas events and preserves the original snapshot during reentrant updates', async () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [
    {id:'a',label:'A',position:{x:0,y:0},width:80,height:40}, {id:'b',label:'B',position:{x:250,y:0},width:80,height:40},
  ], edges: [
    {id:'in',source:'b',target:'a',data:{value:1}}, {id:'loop',source:'a',target:'a',hidden:true}, {id:'out',source:'a',target:'missing'},
  ] }, { minimap: {autoHide:false} });
  try {
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; Object.defineProperties(root, {clientWidth:{value:200},clientHeight:{value:100}}); canvas.setViewport({x:0,y:0,zoom:1});
    const values: string[][] = [];
    canvas.on('miniMapNodeMouseMove', event => {
      if (event.target.kind !== 'miniMapNode') return;
      values.push(event.target.connectedEdges.map(edge => edge.id));
      canvas.graphState.removeEdge('in');
    });
    canvas.on('miniMapNodeMouseMove', event => { if (event.target.kind === 'miniMapNode') values.push(event.target.connectedEdges.map(edge => edge.id)); });
    host.querySelector('[data-minimap-node="a"]')!.dispatchEvent(new MouseEvent('pointermove', {bubbles:true}));
    expect(values).toEqual([['in','loop','out'], ['in','loop','out']]);
    values.length = 0;
    host.querySelector('[data-minimap-node="a"]')!.dispatchEvent(new MouseEvent('pointermove', {bubbles:true}));
    expect(values).toEqual([['loop','out'], ['loop','out']]);
  } finally { canvas.destroy(); host.remove(); }
});

it('does not read graph snapshots for minimap hover without a matching consumer', async () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes:[{id:'a',label:'A',position:{x:0,y:0},width:80,height:40}], edges:[] }, {minimap:{autoHide:false}});
  try {
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; Object.defineProperties(root, {clientWidth:{value:200},clientHeight:{value:100}}); canvas.setViewport({x:0,y:0,zoom:1});
    const spy = vi.spyOn(canvas.graphState, 'getSnapshot');
    const off = canvas.on('miniMapNodeClick', () => {});
    host.querySelector('[data-minimap-node="a"]')!.dispatchEvent(new MouseEvent('pointermove', {bubbles:true}));
    expect(spy).not.toHaveBeenCalled(); off(); off();
  } finally { canvas.destroy(); host.remove(); }
});

it('reuses a proven plain graph index for repeated subscribed hover', async () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, {nodes:[{id:'a',label:'A',position:{x:0,y:0},width:80,height:40}],edges:[{id:'e',source:'a',target:'a'}]}, {minimap:{autoHide:false}});
  try {
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; Object.defineProperties(root, {clientWidth:{value:200},clientHeight:{value:100}}); canvas.setViewport({x:0,y:0,zoom:1});
    expect(canvas.graphState.canSkipSnapshotRead?.()).toBe(true);
    const read = vi.spyOn(canvas.graphState,'getSnapshot'); const results: number[] = [];
    canvas.on('miniMapNodeMouseMove', event => { if(event.target.kind==='miniMapNode') results.push(event.target.connectedEdges.length); });
    const minimapNode = host.querySelector('[data-minimap-node="a"]')!;
    minimapNode.dispatchEvent(new MouseEvent('pointermove',{bubbles:true})); minimapNode.dispatchEvent(new MouseEvent('pointermove',{bubbles:true}));
    expect(results).toEqual([1,1]); expect(read).toHaveBeenCalledTimes(1);
  } finally { canvas.destroy(); host.remove(); }
});

it('isolates mutable edge collections between minimap event listeners', () => {
  const root = document.createElement('div'); root.innerHTML = '<div class="graphkit-minimap"><svg><g data-minimap-node="a"></g></svg></div>'; document.body.append(root);
  const edge = {id:'e',source:'a',target:'b',data:{when:new Date(0),values:new Map([['a',1]])}};
  const events = createWorkflowCanvasEvents({root,getNode:()=>({id:'a'}),getEdge:()=>edge,getConnectedEdges:()=>[edge]}); let observed = -1;
  events.subscribe(event => { if(event.target.kind==='miniMapNode') {event.target.connectedEdges[0]!.data.when.setTime(1000);event.target.connectedEdges[0]!.data.values.set('a',9);} });
  events.subscribe(event => { if(event.target.kind==='miniMapNode') observed=event.target.connectedEdges[0]!.data.when.getTime()+event.target.connectedEdges[0]!.data.values.get('a')!; });
  root.querySelector('[data-minimap-node]')!.dispatchEvent(new MouseEvent('pointermove',{bubbles:true}));
  expect(observed).toBe(1); expect(edge.data.when.getTime()).toBe(0); expect(edge.data.values.get('a')).toBe(1); events.destroy(); root.remove();
});

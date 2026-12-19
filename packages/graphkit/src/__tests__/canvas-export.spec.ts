// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

describe('canvas PNG export', () => {
  it('captures the complete scene independently of the viewport', async () => {
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, { nodes: [
      { id: 'a', label: 'First', position: { x: -400, y: 10 } },
      { id: 'b', label: 'Last', position: { x: 700, y: 20 } },
    ], edges: [{ id: 'e', source: 'a', target: 'b' }] });
    canvas.setViewport({ x: 50, y: 80, zoom: 0.5 });
    const rasterize = vi.fn(async (_svg: string, _width: number, _height: number) => new Blob(['png'], { type: 'image/png' }));
    await canvas.exportPng({ rasterize });
    const svg = rasterize.mock.calls[0]![0];
    expect(svg).toContain('First'); expect(svg).toContain('Last');
    expect(svg).toContain('foreignObject');
    expect(canvas.getViewport()).toEqual({ x: 50, y: 80, zoom: 0.5 });
    canvas.destroy(); host.remove();
  });
  it('reports empty and destroyed canvases', async () => {
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, { nodes: [], edges: [] });
    await expect(canvas.exportPng()).rejects.toThrow('empty');
    canvas.destroy();
    await expect(canvas.exportPng()).rejects.toThrow('destroyed');
    host.remove();
  });
  it('exports hidden jump edges without changing the live scene and includes jump control bounds', async () => {
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, { nodes: [
      { id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 50 },
      { id: 'b', label: 'B', position: { x: 200, y: 0 }, width: 100, height: 50 },
      { id: 'c', label: 'C', position: { x: 1000, y: 0 }, width: 100, height: 50 },
    ], edges: [{ id: 'ab', source: 'a', target: 'b' }, { id: 'bc', source: 'b', target: 'c' }, { id: 'ac', source: 'a', target: 'c' }] });
    const path = host.querySelector<SVGPathElement>('[data-edge-id="ac"]')!;
    expect(path.style.display).toBe('none');
    const controls = host.querySelector<HTMLElement>('[data-jump="ac"]')!.closest('.graphkit-jump-controls')!.parentElement!;
    vi.spyOn(controls, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 50, right: 100, bottom: 500, width: 100, height: 450, x: 0, y: 50, toJSON: () => ({}) });
    const rasterize = vi.fn(async (_svg: string, _width: number, _height: number) => new Blob(['png'], { type: 'image/png' }));
    await canvas.exportPng({ rasterize });
    const svg = rasterize.mock.calls[0]![0];
    const exported = new DOMParser().parseFromString(svg, 'image/svg+xml');
    expect(exported.querySelector('[data-edge-id="ac"]')?.getAttribute('style')).not.toContain('display: none');
    expect(rasterize.mock.calls[0]![2]).toBeGreaterThan(1000);
    expect(path.style.display).toBe('none');
    canvas.destroy(); host.remove();
  });
});

it('exports resting graph styling without changing live trace or selection', async () => {
  const host=document.createElement('div');document.body.append(host);
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0}},{id:'b',label:'B',position:{x:300,y:0},selected:true},{id:'c',label:'C',position:{x:600,y:0}}],edges:[{id:'ab',source:'a',target:'b',selected:true},{id:'bc',source:'b',target:'c'}]},{jumps:false});
  canvas.trace('a',{direction:'out',depth:1}); const live=host.querySelector<HTMLElement>('[data-node-id=c]')!;expect(live.style.opacity).toBe('0.35');
  const rasterize=vi.fn(async (_svg:string,_width:number,_height:number)=>new Blob(['png'],{type:'image/png'}));await canvas.exportPng({rasterize});
  const exported=new DOMParser().parseFromString(rasterize.mock.calls[0]![0],'image/svg+xml');
  const off=exported.querySelector<HTMLElement>('[data-node-id=c]')!;const selected=exported.querySelector<HTMLElement>('[data-node-id=b]')!;
  expect(off.style.opacity).toBe('1');expect(selected.style.boxShadow).toBe('none');expect(live.style.opacity).toBe('0.35');expect(canvas.getSelectedNodes().map(node=>node.id)).toEqual(['b']);canvas.destroy();host.remove();
});

it('preserves live edge presentation when rasterization fails', async () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 300, y: 0 } }], edges: [{ id: 'e', source: 'a', target: 'b', variant: 'failure', execution: 'unfinished', label: 'Failed' }] }, { jumps: false });
  const scene = host.querySelector<HTMLElement>('[data-workflow-scene]')!; const before = scene.outerHTML;
  await expect(canvas.exportPng({ rasterize: async () => { throw new Error('rasterizer failed'); } })).rejects.toThrow('rasterizer failed');
  expect(scene.outerHTML).toBe(before); canvas.destroy(); host.remove();
});

it('does not trigger a route listener that could reenter graph updates during export', async () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 300, y: 0 } }], edges: [{ id: 'e', source: 'a', target: 'b', label: 'before' }] }, { jumps: false });
  let changed = false; const unsubscribe = canvas.onRoutesChange(() => { if (!changed) { changed = true; canvas.graphState.updateEdge('e', { label: 'after' }); } });
  const rasterize = vi.fn(async (_svg: string) => new Blob(['png'], { type: 'image/png' })); await canvas.exportPng({ rasterize });
  expect(changed).toBe(false); expect(rasterize.mock.calls[0]![0]).toContain('before'); expect(host.querySelector('[data-edge-label="e"]')?.textContent).toBe('before');
  unsubscribe(); canvas.destroy(); host.remove();
});

it('does not call a failing route listener while exporting a settled scene', async () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 300, y: 0 } }], edges: [{ id: 'e', source: 'a', target: 'b', variant: 'failure', execution: 'unfinished' }] }, { jumps: false });
  const path = host.querySelector<SVGPathElement>('[data-edge-id="e"]')!; const before = path.getAttribute('style');
  const unsubscribe = canvas.onRoutesChange(() => { throw new Error('route listener failed'); });
  const rasterize = vi.fn(async (_svg: string) => new Blob(['png'], { type: 'image/png' }));
  await expect(canvas.exportPng({ rasterize })).resolves.toBeInstanceOf(Blob); expect(path.getAttribute('style')).toBe(before); expect(rasterize).toHaveBeenCalledOnce();
  unsubscribe(); canvas.destroy(); host.remove();
});

it('excludes the transient connection layer, including custom previews, from PNG', async () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 50 }], edges: [] });
  const layer = host.querySelector<SVGSVGElement>('[data-workflow-connection-layer]')!; const custom = document.createElementNS('http://www.w3.org/2000/svg', 'path'); custom.dataset.transientConnectionFixture = ''; layer.append(custom);
  const rasterize = vi.fn(async (_svg: string) => new Blob(['png'], { type: 'image/png' }));
  try { await canvas.exportPng({ rasterize }); expect(rasterize.mock.calls[0]![0]).not.toContain('data-workflow-connection-layer'); expect(rasterize.mock.calls[0]![0]).not.toContain('data-transient-connection-fixture'); expect(custom.isConnected).toBe(true); }
  finally { canvas.destroy(); host.remove(); }
});

it('excludes the active selection rectangle from export without changing the live overlay', async () => {
 const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:10,y:10},width:40,height:40},{id:'b',label:'B',position:{x:100,y:10},width:40,height:40}],edges:[]});
 try {
  canvas.setViewport({x:0,y:0,zoom:1});const root=host.querySelector<HTMLElement>('.graphkit-canvas')!;
  const pointer=(type:string,x:number,y:number,shiftKey=false)=>{const event=new MouseEvent(type,{bubbles:true,button:0,clientX:x,clientY:y,shiftKey});Object.defineProperty(event,'pointerId',{value:7});return event;};
  root.dispatchEvent(pointer('pointerdown',0,0,true));root.dispatchEvent(pointer('pointermove',150,60));root.dispatchEvent(pointer('pointerup',150,60));expect(host.querySelector('[data-selection-overlay]')).not.toBeNull();
  const rasterize=vi.fn(async (_svg:string,_width:number,_height:number)=>new Blob(['png'],{type:'image/png'}));await canvas.exportPng({rasterize});
  const exported=new DOMParser().parseFromString(rasterize.mock.calls[0]![0],'image/svg+xml');expect(exported.querySelector('[data-selection-overlay]')).toBeNull();expect(host.querySelector('[data-selection-overlay]')).not.toBeNull();
 } finally {canvas.destroy();host.remove();}
});

it('keeps authored shadows on an open group and child while removing selection rings', async () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'group', label: 'Group', position: { x: 0, y: 0 }, width: 400, height: 250, group: { expanded: true }, style: { boxShadow: '20px 0 0 red' } },
    { id: 'child', label: 'Child', parentId: 'group', position: { x: 30, y: 50 }, width: 100, height: 60, selected: true, style: { boxShadow: '10px 0 0 blue' } },
    { id: 'selected', label: 'Selected', position: { x: 500, y: 0 }, selected: true },
  ], edges: [] }, { jumps: false });
  canvas.previewNode('group');
  const rasterize = vi.fn(async (_svg: string) => new Blob(['png'], { type: 'image/png' }));
  await canvas.exportPng({ rasterize });
  const exported = new DOMParser().parseFromString(rasterize.mock.calls[0]![0], 'image/svg+xml');
  expect(exported.querySelector<HTMLElement>('[data-node-id="group"]')!.style.boxShadow).toContain('20px');
  expect(exported.querySelector<HTMLElement>('[data-node-id="child"]')!.style.boxShadow).toContain('10px');
  expect(exported.querySelector<HTMLElement>('[data-node-id="selected"]')!.style.boxShadow).toBe('none');
  canvas.destroy(); host.remove();
});

it('restores authored node opacity after trace and in PNG while trace is active', async () => {
  const host=document.createElement('div'); document.body.append(host);
  const canvas=createWorkflowCanvas(host,{nodes:[
    {id:'a',label:'A',position:{x:0,y:0}},
    {id:'b',label:'B',position:{x:300,y:0},style:{opacity:0.4}},
  ],edges:[]},{jumps:false});
  const node=host.querySelector<HTMLElement>('[data-node-id=b]')!;
  expect(node.style.opacity).toBe('0.4');
  canvas.trace('a',{direction:'out',depth:'all'}); expect(node.style.opacity).toBe('0.35');
  const rasterize=vi.fn(async (_svg:string)=>new Blob(['png'],{type:'image/png'}));
  await canvas.exportPng({rasterize});
  const exported=new DOMParser().parseFromString(rasterize.mock.calls[0]![0],'image/svg+xml');
  expect(exported.querySelector<HTMLElement>('[data-node-id=b]')!.style.opacity).toBe('0.4');
  expect(node.style.opacity).toBe('0.35'); canvas.clearTrace(); expect(node.style.opacity).toBe('0.4');
  node.style.setProperty('opacity', '0.7', 'important');
  canvas.trace('a',{direction:'out',depth:'all'}); canvas.clearTrace();
  expect(node.style.opacity).toBe('0.7'); expect(node.style.getPropertyPriority('opacity')).toBe('important');
  canvas.trace('a',{direction:'out',depth:'all'}); node.style.opacity='0.2'; canvas.clearTrace();
  expect(node.style.opacity).toBe('0.2');
  canvas.trace('a',{direction:'out',depth:'all'}); canvas.graphState.updateNode('b',{style:{opacity:0.35}}); canvas.clearTrace();
  expect(node.style.opacity).toBe('0.35');
  canvas.destroy(); host.remove();
});

it.each([
  ['undefined', undefined, '0.8'], ['an empty fallback array', [], '0.8'], ['a rejected value', 'not-an-opacity', '0.8'], ['undefined without a host opacity', undefined, ''],
] as const)('restores the authored opacity after a trace when a graph style update writes %s', (_name, opacity, expected) => {
  const host=document.createElement('div');document.body.append(host);
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0}},{id:'b',label:'B',position:{x:300,y:0}}],edges:[]},{jumps:false});
  const node=host.querySelector<HTMLElement>('[data-node-id=b]')!; if (expected) node.style.opacity=expected;
  canvas.trace('a',{direction:'out',depth:'all'}); expect(node.style.opacity).toBe('0.35');
  canvas.graphState.updateNode('b',{style:{opacity:opacity as never}}); canvas.clearTrace();
  expect(node.style.opacity).toBe(expected);
  canvas.destroy(); host.remove();
});

it('applies host node export styles to the detached graph wrapper before rasterization', async () => {
  const host=document.createElement('div');document.body.append(host);
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0}},{id:'b',label:'B',selected:true,position:{x:300,y:0}}],edges:[]},{jumps:false});
  canvas.trace('a',{direction:'out',depth:'all'});
  const live=host.querySelector<HTMLElement>('[data-node-id=b]')!;const before=live.getAttribute('style');
  const child=document.createElement('span');child.dataset.nodeId='b';child.style.boxShadow='2px 0 0 blue';child.style.opacity='0.7';live.append(child);
  const resolveNodeExportStyle=vi.fn((id:string)=>id==='b'?{opacity:0.4,boxShadow:'30px 0 0 red'}:undefined);
  const rasterize=vi.fn(async (_svg:string)=>new Blob(['png'],{type:'image/png'}));
  await canvas.exportPng({rasterize,resolveNodeExportStyle});
  const exported=new DOMParser().parseFromString(rasterize.mock.calls[0]![0],'image/svg+xml');
  const target=exported.querySelector<HTMLElement>('[data-node-id=b]')!;
  expect(target.style.opacity).toBe('0.4');expect(target.style.boxShadow).toContain('30px');
  const nested=target.querySelector<HTMLElement>('[data-node-id=b]')!;expect(nested.style.boxShadow).toContain('2px');expect(nested.style.opacity).toBe('0.7');
  expect(resolveNodeExportStyle.mock.calls.filter(([id])=>id==='b')).toHaveLength(1);
  expect(live.getAttribute('style')).toBe(before);canvas.destroy();host.remove();
});

it('rejects node style resolver failures, invalid values and graph changes', async () => {
  const host=document.createElement('div');document.body.append(host);
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0}}],edges:[]},{jumps:false});
  const rasterize=vi.fn(async (_svg:string)=>new Blob(['png'],{type:'image/png'}));
  await expect(canvas.exportPng({rasterize,resolveNodeExportStyle:()=>({opacity:2})})).rejects.toThrow(/opacity/i);
  await expect(canvas.exportPng({rasterize,resolveNodeExportStyle:(() => Promise.resolve({opacity:0.5})) as never})).rejects.toThrow(/synchronous/i);
  await expect(canvas.exportPng({rasterize,resolveNodeExportStyle:()=>{throw new Error('host failed')}})).rejects.toThrow('host failed');
  const controller=new AbortController();
  await expect(canvas.exportPng({rasterize,signal:controller.signal,resolveNodeExportStyle:()=>{controller.abort();return {opacity:0.5}}})).rejects.toMatchObject({name:'AbortError'});
  await expect(canvas.exportPng({rasterize,resolveNodeExportStyle:()=>{canvas.setViewport({x:5,y:0,zoom:1});return {opacity:0.5}}})).rejects.toThrow(/viewport changed/i);
  await expect(canvas.exportPng({rasterize,resolveNodeExportStyle:()=>{canvas.graphState.updateNode('a',{label:'changed'});return {opacity:0.5}}})).rejects.toThrow(/graph changed/i);
  expect(canvas.graphState.getNode('a')?.label).toBe('changed');expect(rasterize).not.toHaveBeenCalled();
  canvas.destroy();host.remove();
});

it('stops node style resolution when the host destroys the canvas', async () => {
  const host=document.createElement('div');document.body.append(host);
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'A',position:{x:0,y:0}},{id:'b',label:'B',position:{x:300,y:0}}],edges:[]},{jumps:false});
  const rasterize=vi.fn(async (_svg:string)=>new Blob(['png'],{type:'image/png'}));const calls:string[]=[];
  await expect(canvas.exportPng({rasterize,resolveNodeExportStyle:id=>{calls.push(id);canvas.destroy();return {opacity:0.5}}})).rejects.toThrow();
  expect(calls).toEqual(['a']);expect(rasterize).not.toHaveBeenCalled();host.remove();
});

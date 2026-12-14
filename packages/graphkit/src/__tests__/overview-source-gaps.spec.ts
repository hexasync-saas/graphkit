// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';
import { createWorkflowMinimap } from '../minimap.js';
import { createJumpControls, type JumpControlOptions } from '../jump-controls.js';

it('ignores zero-size unmeasured nodes when deciding whether to show the minimap', () => {
  const host = document.createElement('div'); document.body.append(host);
  const state = { nodes: [{ id: 'a', position: { x: 1000, y: 0 }, width: 0, height: 0 }], pane: { width: 200, height: 100 }, viewport: { x: 0, y: 0, zoom: 1 } };
  const minimap = createWorkflowMinimap(host, state, { onViewportChange: vi.fn() });
  try {
    expect(host.querySelector<HTMLElement>('.graphkit-minimap')!.hidden).toBe(true);
    minimap.update({ ...state, nodes: [{ ...state.nodes[0]!, width: 100, height: 50 }] });
    expect(host.querySelector<HTMLElement>('.graphkit-minimap')!.hidden).toBe(false);
  } finally { minimap.destroy(); host.remove(); }
});

it('allows a host to put every jump into overflow without dropping links', () => {
  const host = document.createElement('div'); document.body.append(host); const jump = vi.fn();
  const options = { nodeId: 'a', edges: [{ id: 'e1', source: 'a', target: 'b' }, { id: 'e2', source: 'a', target: 'c' }], jumps: new Set(['e1', 'e2']), onJump: jump, maxChips: 0 } satisfies JumpControlOptions;
  const controls = createJumpControls(host, options);
  try {
    const overflow = host.querySelector<HTMLButtonElement>('[data-jump-overflow]')!; expect(overflow).not.toBeNull();
    expect([...host.querySelectorAll<HTMLElement>('[data-jump]')].every(item => !!item.closest('[hidden]'))).toBe(true);
    overflow.click(); const second = host.querySelector<HTMLButtonElement>('[data-jump="e2"]')!; expect(second.closest('[hidden]')).toBeNull();
    second.focus(); second.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); expect(document.activeElement).toBe(overflow); expect(overflow.getAttribute('aria-expanded')).toBe('false');
    overflow.click(); second.click();
    expect(jump).toHaveBeenCalledWith('c', 'e2');
  } finally { controls.destroy(); host.remove(); }
});

it('updates direct chip count without losing keyboard access or any links', () => {
  const host = document.createElement('div'); document.body.append(host); const onJump = vi.fn();
  const edges = [{ id: 'e1', source: 'a', target: 'b' }, { id: 'e2', source: 'a', target: 'c' }, { id: 'e3', source: 'a', target: 'd' }];
  const options = { nodeId: 'a', edges, jumps: new Set(edges.map(edge => edge.id)), onJump, maxChips: 2 };
  const controls = createJumpControls(host, options);
  try {
    host.querySelector<HTMLButtonElement>('[data-jump="e1"]')!.focus(); controls.update({ ...options, maxChips: 0 });
    const overflow = host.querySelector<HTMLButtonElement>('[data-jump-overflow]')!;
    expect(document.activeElement).toBe(overflow); expect(overflow.textContent).toBe('+3'); overflow.click();
    expect(host.querySelectorAll('[data-jump]')).toHaveLength(3); host.querySelector<HTMLButtonElement>('[data-jump="e3"]')!.click();
    expect(onJump).toHaveBeenCalledWith('d', 'e3');
    controls.update({ ...options, maxChips: Infinity }); expect(host.querySelector('[data-jump-overflow]')).toBeNull(); expect(host.querySelectorAll('[data-jump]')).toHaveLength(3);
  } finally { controls.destroy(); host.remove(); }
});

it('provides node label and independent plain data to minimap callbacks', () => {
  class HostValue { count=1; } const opaque=new HostValue(); const data={nested:{count:1},opaque};
  const host=document.createElement('div');const seen:number[]=[];const renders:string[]=[];
  const node={id:'a',label:'Task A',data,position:{x:0,y:0},width:40,height:30};
  const map=createWorkflowMinimap(host,{nodes:[node],viewport:{x:0,y:0,zoom:1},pane:{width:200,height:100}},{autoHide:false,onViewportChange:vi.fn(),
    nodeColor(value) { expect(value.label).toBe('Task A'); const metadata=value.data as typeof data; seen.push(metadata.nested.count);expect(metadata.opaque).toBe(opaque);metadata.nested.count=9;return 'red'; },
    nodeStrokeColor(value) {seen.push((value.data as typeof data).nested.count);return 'black';},
    nodeRenderer(container,context) {renders.push(`${context.node.label}:${(context.node.data as typeof data).nested.count}`);container.textContent='x';return {update(next){renders.push(`${next.node.label}:${(next.node.data as typeof data).nested.count}`);},dispose(){}};},
  });
  try {expect(seen).toEqual([1,1]);expect(renders).toEqual(['Task A:1']);expect(data.nested.count).toBe(1);}
  finally {map.destroy();}
});

it('retains typed node data through the canvas minimap projection', async () => {
  const host=document.createElement('div');document.body.append(host);
  const seen:unknown[]=[];const data={category:'orders'};
  const canvas=createWorkflowCanvas(host,{nodes:[{id:'a',label:'Orders',data,position:{x:0,y:0},width:100,height:50}],edges:[]},{minimap:{autoHide:false,nodeColor(node){seen.push([node.label,(node.data as typeof data).category]);return 'red';}}});
  try {const root=host.querySelector<HTMLElement>('.graphkit-canvas')!;Object.defineProperties(root,{clientWidth:{value:400},clientHeight:{value:300}});canvas.setViewport({x:0,y:0,zoom:1});expect(seen).toContainEqual(['Orders','orders']);expect(canvas.graphState.getNode('a')?.data).toEqual(data);}
  finally {canvas.destroy();host.remove();}
});

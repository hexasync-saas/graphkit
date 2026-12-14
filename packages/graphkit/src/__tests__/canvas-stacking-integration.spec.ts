// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

it('interleaves node and edge levels and keeps focus when selection changes levels', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'A', position: { x: 0, y: 0 }, zIndex: 5 },
    { id: 'b', label: 'B', position: { x: 300, y: 0 }, zIndex: 1 },
  ], edges: [{ id: 'ab', source: 'a', target: 'b', zIndex: 3 }] }, { zIndexMode: 'manual', jumps: false });
  const a = host.querySelector<HTMLElement>('[data-node-id="a"]')!; const b = host.querySelector<HTMLElement>('[data-node-id="b"]')!;
  const hit = host.querySelector<SVGElement>('[data-edge-hit="ab"]')!; const layer = hit.closest<SVGElement>('[data-workflow-edge-layer]')!;
  expect(Number(b.style.zIndex)).toBeLessThan(Number(layer.style.zIndex)); expect(Number(layer.style.zIndex)).toBeLessThan(Number(a.style.zIndex));
  hit.focus(); canvas.setGraph({ nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, zIndex: 5 }, { id: 'b', label: 'B', position: { x: 300, y: 0 }, zIndex: 1 }], edges: [{ id: 'ab', source: 'a', target: 'b', zIndex: 9 }] });
  expect(document.activeElement).toBe(hit); expect(hit.closest<SVGElement>('[data-workflow-edge-layer]')!.style.zIndex).not.toBe(layer.style.zIndex);
  canvas.destroy(); host.remove();
});

it('clips controls against higher unrelated nodes while retaining parent/child precedence', () => {
  const host=document.createElement('div'); document.body.append(host);
  const nodes=[{id:'g',label:'Group',position:{x:0,y:0},width:100,height:80,group:{expanded:true},zIndex:0}, {id:'c',label:'Child',parentId:'g',position:{x:0,y:0},width:50,height:50,selected:true,resizable:true,zIndex:0}, {id:'other',label:'Other',position:{x:0,y:0},width:25,height:25,zIndex:10}];
  const canvas=createWorkflowCanvas(host,{nodes,edges:[]},{zIndexMode:'manual'});
  const toggle=host.querySelector<HTMLElement>('[data-group-toggle=g]')!;
  expect(toggle.closest('[data-workflow-occluder=other]')).not.toBeNull();
  expect(toggle.closest('[data-workflow-occluder=c]')).toBeNull();
  canvas.setGraph({nodes:nodes.map(n=>n.id==='other'?{...n,position:{x:400,y:400}}:n),edges:[]});
  expect(toggle.closest('[data-workflow-occluder=other]')).toBeNull(); expect(toggle.isConnected).toBe(true);
  canvas.destroy(); host.remove();
});

it('keeps resize controls at their owner stacking rank when edge levels change', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, selected: true, resizable: true, zIndex: 0 }, { id: 'b', label: 'B', position: { x: 300, y: 0 }, zIndex: 0 }], edges: [{ id: 'ab', source: 'a', target: 'b', zIndex: 10 }] }, { zIndexMode: 'manual', jumps: false });
  try {
    const node = host.querySelector<HTMLElement>('[data-node-id=a]')!; const control = host.querySelector<HTMLElement>('[data-workflow-control-owner=a][data-workflow-control-key=resize]')!; const hit = host.querySelector<SVGElement>('[data-edge-hit=ab]')!;
    expect(control.style.zIndex).toBe(node.style.zIndex); expect(Number(hit.closest<SVGElement>('[data-workflow-edge-layer]')!.style.zIndex)).toBeGreaterThan(Number(control.style.zIndex));
    canvas.graphState.updateEdge('ab', { zIndex: -1 }); expect(control.style.zIndex).toBe(node.style.zIndex); expect(Number(hit.closest<SVGElement>('[data-workflow-edge-layer]')!.style.zIndex)).toBeLessThan(Number(control.style.zIndex));
    canvas.graphState.updateNode('a', { position: { x: 10, y: 10 } }); expect(control.style.zIndex).toBe(node.style.zIndex);
  } finally { canvas.destroy(); host.remove(); }
});

it('ranks group toggles with their owner until a visible descendant needs precedence', () => {
  const host = document.createElement('div'); document.body.append(host);
  const group = { id: 'g', label: 'Group', position: { x: 0, y: 0 }, width: 200, height: 140, zIndex: 0, group: { expanded: true } };
  const child = { id: 'c', label: 'Child', parentId: 'g', position: { x: 20, y: 30 }, width: 100, height: 80, zIndex: 5, group: { expanded: true } };
  const grandchild = { id: 'd', label: 'Grandchild', parentId: 'c', position: { x: 10, y: 20 }, width: 60, height: 30, zIndex: 6 };
  const canvas = createWorkflowCanvas(host, { nodes: [group], edges: [] }, { zIndexMode: 'manual', jumps: false });
  const rank = (id: string) => host.querySelector<HTMLElement>(`[data-workflow-control-owner="${id}"][data-workflow-control-key="group"]`)!.style.zIndex;
  const nodeRank = (id: string) => host.querySelector<HTMLElement>(`[data-node-id="${id}"]`)!.style.zIndex;
  try {
    expect(rank('g')).toBe(nodeRank('g'));
    canvas.setGraph({ nodes: [group, child, grandchild], edges: [] }); expect(rank('g')).toBe('2147483646'); expect(rank('c')).toBe('2147483646');
    canvas.setGraph({ nodes: [group, { ...child, group: { expanded: false } }, grandchild], edges: [] }); expect(rank('g')).toBe('2147483646'); expect(rank('c')).toBe(nodeRank('c'));
    canvas.setGraph({ nodes: [group], edges: [] }); expect(rank('g')).toBe(nodeRank('g'));
  } finally { canvas.destroy(); host.remove(); }
});

it.each(['open', 'closed'] as const)('preserves edge focus when its layer changes in a %s shadow root', mode => {
  const outer = document.createElement('div'); document.body.append(outer); const shadow = outer.attachShadow({ mode }); const host = document.createElement('div'); shadow.append(host);
  const nodes = [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, zIndex: 5 }, { id: 'b', label: 'B', position: { x: 300, y: 0 }, zIndex: 1 }];
  const canvas = createWorkflowCanvas(host, { nodes, edges: [{ id: 'ab', source: 'a', target: 'b', zIndex: 3 }] }, { zIndexMode: 'manual', jumps: false });
  try { const hit = host.querySelector<SVGElement>('[data-edge-hit="ab"]')!; hit.focus(); expect(shadow.activeElement).toBe(hit); canvas.setGraph({ nodes, edges: [{ id: 'ab', source: 'a', target: 'b', zIndex: 9 }] }); expect(shadow.activeElement).toBe(hit); }
  finally { canvas.destroy(); outer.remove(); }
});

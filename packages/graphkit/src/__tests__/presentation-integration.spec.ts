// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowCanvas, createWorkflowPersistence, deserializeWorkflowGraph, serializeWorkflowGraph } from '../index';

it('restores a serialized graph and viewport into another canvas', () => {
  const first = document.createElement('div'); const second = document.createElement('div');
  document.body.append(first, second);
  const source = createWorkflowCanvas(first, { nodes: [{ id: 'a', label: 'A', position: { x: 2, y: 3 }, data: { count: 1 } }], edges: [] });
  source.setViewport({ x: 12, y: 18, zoom: 0.7 });
  const saved = serializeWorkflowGraph(source.getSnapshot(), source.getViewport());
  const restored = deserializeWorkflowGraph<ReturnType<typeof source.getSnapshot>['nodes'][number], ReturnType<typeof source.getSnapshot>['edges'][number]>(saved);
  const target = createWorkflowCanvas(second, { nodes: [], edges: [] });
  target.setGraph(restored.graph); target.setViewport(restored.viewport);
  expect(target.getSnapshot()).toEqual(source.getSnapshot());
  expect(target.getViewport()).toEqual(source.getViewport());
  source.destroy(); target.destroy(); first.remove(); second.remove();
});

it('restores host-owned positions and viewport without losing node data', async () => {
  const host = document.createElement('div');
  document.body.append(host);
  let stored: string | null = null;
  const persistence = createWorkflowPersistence({ load: () => stored, save: (value) => { stored = value; } });
  const data = { action: () => 'hello' };
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, data }], edges: [] });
  canvas.setViewport({ x: -42, y: 31, zoom: 0.75 });
  await persistence.save({ positions: [{ id: 'a', x: 25, y: 35 }], viewport: canvas.getViewport() });
  canvas.setViewport({ x: 0, y: 0, zoom: 1 });
  const saved = (await persistence.restore())!;
  const graph = canvas.getSnapshot();
  const positions = new Map(saved.positions.map((position) => [position.id, position]));
  canvas.setGraph({ ...graph, nodes: graph.nodes.map((node) => ({ ...node, position: positions.get(node.id) ?? node.position })) });
  canvas.setViewport(saved.viewport);
  expect(canvas.getViewport()).toEqual({ x: -42, y: 31, zoom: 0.75 });
  expect(canvas.getSnapshot().nodes[0]?.position).toMatchObject({ x: 25, y: 35 });
  const restoredData = (canvas.getSnapshot().nodes[0] as typeof graph.nodes[number] & { data: typeof data }).data;
  expect(restoredData).not.toBe(data);
  expect(restoredData.action).toBe(data.action);
  restoredData.action = () => 'changed';
  expect(data.action()).toBe('hello');
  expect((canvas.getSnapshot().nodes[0] as typeof graph.nodes[number] & { data: typeof data }).data.action()).toBe('hello');
  expect(() => canvas.setViewport({ x: NaN, y: 0, zoom: 1 })).toThrow();
  expect(canvas.getViewport().x).toBe(-42);
  canvas.destroy(); host.remove();
});

it('persists a node placed by snapping just before the flow origin', () => {
  const host=document.createElement('div');document.body.append(host);
  const canvas=createWorkflowCanvas(host,{nodes:[],edges:[]},{snapToGrid:true,snapGrid:[15,15],jumps:false});
  canvas.setViewport({x:100,y:100,zoom:1});
  const position=canvas.screenToFlowPosition({x:98,y:120});
  expect(Object.is(position.x,-0)).toBe(false);
  canvas.graphState.addNode({id:'placed',label:'Placed',position});
  const restored=deserializeWorkflowGraph(serializeWorkflowGraph(canvas.getSnapshot(),canvas.getViewport()));
  expect(restored.graph.nodes[0]!.position).toEqual({x:0,y:15});
  canvas.destroy();host.remove();
});

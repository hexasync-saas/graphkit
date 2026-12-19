// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

it('uses global origin for nested nodes while retaining individual overrides and graph ownership', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'g', label: 'Group', position: { x: 100, y: 50 }, width: 100, height: 80, group: { expanded: true } },
    { id: 'c', label: 'Child', parentId: 'g', position: { x: 50, y: 30 }, width: 20, height: 10 },
    { id: 'o', label: 'Override', parentId: 'g', position: { x: 50, y: 30 }, width: 20, height: 10, origin: [0, 0] },
  ], edges: [] }, { nodeOrigin: [0.5, 0.5] });
  expect(canvas.getNodeAbsoluteBounds('g')).toEqual({ x: 50, y: 10, width: 100, height: 80 });
  expect(canvas.getNodeAbsoluteBounds('c')).toEqual({ x: 90, y: 35, width: 20, height: 10 });
  expect(canvas.getNodeAbsoluteBounds('o')).toEqual({ x: 100, y: 40, width: 20, height: 10 });
  expect(canvas.getSnapshot().nodes[1]!.origin).toBeUndefined();
  expect(canvas.changeParent('c')).toBe('committed'); expect(canvas.getNodeAbsoluteBounds('c')).toEqual({ x: 90, y: 35, width: 20, height: 10 });
  canvas.destroy(); host.remove();
});

it('clamps global and parent geometry without mutating controlled state, including reparent proposals', () => {
  const host = document.createElement('div'); document.body.append(host); let proposed: unknown;
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'g', label: 'Group', position: { x: 1000, y: 30 }, width: 100, height: 100, group: { expanded: true } },
    { id: 'c', label: 'Child', parentId: 'g', extent: 'parent', position: { x: 200, y: 20 }, width: 20, height: 20 },
  ], edges: [] }, { nodeExtent: [[0, 0], [300, 200]], controlled: { nodes: true }, onChange: next => { proposed = next; } });
  expect(canvas.getNodeAbsoluteBounds('g')?.x).toBe(200); expect(canvas.getNodeAbsoluteBounds('c')?.x).toBe(280);
  expect(canvas.getSnapshot().nodes[0]!.position.x).toBe(1000);
  expect(canvas.changeParent('c')).toBe('proposed'); expect(canvas.getSnapshot().nodes[1]!.parentId).toBe('g');
  expect((proposed as { nodes: { id: string; position: { x: number } }[] }).nodes.find(node => node.id === 'c')?.position.x).toBe(280);
  canvas.destroy(); host.remove();
});

it('drags from clamped visual geometry without changing host state before the gesture', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'n', label: 'Node', selected: true, position: { x: 1000, y: 0 }, width: 100, height: 50 }], edges: [] }, { nodeExtent: [[0, 0], [300, 200]] });
  canvas.setViewport({ x: 0, y: 0, zoom: 1 }); expect(canvas.getNodeAbsoluteBounds('n')?.x).toBe(200); expect(canvas.getSnapshot().nodes[0]!.position.x).toBe(1000);
  const node = host.querySelector<HTMLElement>('[data-node-id=n]')!;
  const pointer = (type: string, x: number) => { const event = new MouseEvent(type, { bubbles: true, button: 0, clientX: x }); Object.defineProperty(event, 'pointerId', { value: 8 }); return event; };
  node.dispatchEvent(pointer('pointerdown', 220)); node.dispatchEvent(pointer('pointermove', 170)); node.dispatchEvent(pointer('pointerup', 170));
  expect(canvas.getNodeAbsoluteBounds('n')?.x).toBe(150); expect(canvas.getSnapshot().nodes[0]!.position.x).toBe(150);
  canvas.destroy(); host.remove();
});

it('resizes from the clamped visual rectangle while preserving the opposite edge', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'n', label: 'Node', selected: true, resizable: true, position: { x: 1000, y: 0 }, width: 100, height: 50 }], edges: [] }, { nodeExtent: [[0, 0], [300, 200]] });
  const handle = host.querySelector<HTMLElement>('[data-workflow-control-owner="n"] [data-resize-handle="e"]')!;
  handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
  expect(canvas.getNodeAbsoluteBounds('n')).toEqual({ x: 200, y: 0, width: 99, height: 50 });
  expect(canvas.getSnapshot().nodes[0]).toMatchObject({ position: { x: 200, y: 0 }, width: 99 });
  canvas.destroy(); host.remove();
});

it('proposes movement from clamped geometry without changing controlled nodes', () => {
  const host = document.createElement('div'); document.body.append(host); let proposed: unknown;
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'n', label: 'Node', selected: true, position: { x: 1000, y: 20 }, width: 100, height: 50 }], edges: [] }, { nodeExtent: [[0, 0], [300, 200]], controlled: { nodes: true }, onChange: next => { proposed = next; } });
  const node = host.querySelector<HTMLElement>('[data-node-id=n]')!; node.focus(); node.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', shiftKey: true, bubbles: true }));
  expect(canvas.getSnapshot().nodes[0]!.position.x).toBe(1000); expect(canvas.getNodeAbsoluteBounds('n')?.x).toBe(200);
  expect((proposed as { nodes: { position: { x: number } }[] }).nodes[0]!.position.x).toBe(180);
  canvas.destroy(); host.remove();
});

it('uses global origin for resize without inserting it in host records', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'n', label: 'Node', selected: true, resizable: true, position: { x: 100, y: 100 }, width: 100, height: 50 }], edges: [] }, { nodeOrigin: [0.5, 0.5] });
  host.querySelector<HTMLElement>('[data-workflow-control-owner="n"] [data-resize-handle="e"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  expect(canvas.getNodeAbsoluteBounds('n')).toEqual({ x: 50, y: 75, width: 101, height: 50 });
  expect(canvas.getSnapshot().nodes[0]).toMatchObject({ position: { x: 100.5, y: 100 }, width: 101 }); expect(canvas.getSnapshot().nodes[0]!.origin).toBeUndefined();
  canvas.destroy(); host.remove();
});

it('updates geometry policy at runtime without mutating controlled nodes or caller inputs', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'n', label: 'Node', position: { x: 100, y: 100 }, width: 100, height: 50 }], edges: [] }, { controlled: { nodes: true } });
  const origin: [number, number] = [0.5, 0.5]; const extent: [[number, number], [number, number]] = [[0, 0], [100, 100]];
  canvas.setNodeGeometryPolicy({ nodeOrigin: origin, nodeExtent: extent }); origin[0] = 0; extent[1][0] = 1000;
  expect(canvas.getNodeAbsoluteBounds('n')).toEqual({ x: 0, y: 50, width: 100, height: 50 });
  expect(canvas.getSnapshot().nodes[0]).toMatchObject({ position: { x: 100, y: 100 } }); expect(canvas.getSnapshot().nodes[0]!.origin).toBeUndefined();
  canvas.setNodeGeometryPolicy({ nodeExtent: null }); expect(canvas.getNodeAbsoluteBounds('n')).toEqual({ x: 50, y: 75, width: 100, height: 50 });
  expect(() => canvas.setNodeGeometryPolicy({ nodeOrigin: [NaN, 0] })).toThrow(/origin/); expect(canvas.getNodeAbsoluteBounds('n')?.x).toBe(50);
  canvas.destroy(); host.remove();
});

it('preserves a reentrant policy update while cancelling a drag', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'n', label: 'Node', selected: true, position: { x: 100, y: 40 }, width: 100, height: 50 }], edges: [] });
  canvas.setViewport({ x: 0, y: 0, zoom: 1 }); canvas.on('nodeDragStop', () => canvas.setNodeGeometryPolicy({ nodeOrigin: [1, 0] }));
  const node = host.querySelector<HTMLElement>('[data-node-id=n]')!;
  const pointer = (type: string, x: number) => { const event = new MouseEvent(type, { bubbles: true, button: 0, clientX: x }); Object.defineProperty(event, 'pointerId', { value: 12 }); return event; };
  node.dispatchEvent(pointer('pointerdown', 120)); node.dispatchEvent(pointer('pointermove', 140)); canvas.setNodeGeometryPolicy({ nodeOrigin: [0.5, 0.5] });
  expect(canvas.getNodeAbsoluteBounds('n')).toEqual({ x: 0, y: 40, width: 100, height: 50 }); expect(canvas.getSnapshot().nodes[0]!.position.x).toBe(100);
  canvas.destroy(); host.remove();
});

it('applies per-node coordinate extents relative to parents and lets root extents override global bounds', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'g', label: 'Group', position: { x: 1000, y: 0 }, width: 100, height: 100, group: { expanded: true } },
    { id: 'c', label: 'Child', parentId: 'g', position: { x: 100, y: 10 }, width: 20, height: 20, extent: [[10, 0], [90, 80]] },
    { id: 'r', label: 'Root', position: { x: -100, y: 0 }, width: 20, height: 20, extent: [[-200, 0], [0, 100]] },
  ], edges: [] }, { nodeExtent: [[0, 0], [300, 200]] });
  expect(canvas.getNodeAbsoluteBounds('g')?.x).toBe(200); expect(canvas.getNodeAbsoluteBounds('c')?.x).toBe(270); expect(canvas.getNodeAbsoluteBounds('r')?.x).toBe(-100);
  canvas.setNodeGeometryPolicy({ nodeExtent: null }); expect(canvas.getNodeAbsoluteBounds('g')?.x).toBe(1000); expect(canvas.getNodeAbsoluteBounds('c')?.x).toBe(1070);
  expect(canvas.getSnapshot().nodes[1]!.position.x).toBe(100); canvas.destroy(); host.remove();
});

it('applies and replaces host node styles and sends background to source minimap mode', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'n', label: 'Node', selected: true, position: { x: 0, y: 0 }, width: 100, height: 50, style: { backgroundColor: 'red', color: 'white', boxShadow: '0 0 3px red', outline: '2px solid red' } }], edges: [] }, { minimap: { geometryMode: 'vue-flow' } });
  Object.defineProperties(host.querySelector('.graphkit-canvas')!, { clientWidth: { value: 600 }, clientHeight: { value: 400 } }); canvas.setViewport({ x: 0, y: 0, zoom: 1 });
  const node = host.querySelector<HTMLElement>('[data-node-id=n]')!; expect(node.style.backgroundColor).toBe('red'); expect(node.style.color).toBe('white');
  node.focus(); node.blur(); expect(node.style.outline).toBe('2px solid red');
  canvas.setGraph({ nodes: [{ ...canvas.getSnapshot().nodes[0]!, selected: false }], edges: [] }); expect(node.style.boxShadow).toBe('red 0px 0px 3px');
  expect(host.querySelector('[data-minimap-node=n] path, [data-minimap-node=n] rect')?.getAttribute('fill')).toBe('red');
  canvas.setGraph({ nodes: [{ id: 'n', label: 'Node', selected: true, position: { x: 0, y: 0 }, width: 100, height: 50, style: { backgroundColor: 'blue' } }], edges: [] });
  expect(node.style.backgroundColor).toBe('blue'); expect(node.style.color).toBe(''); expect(node.style.boxShadow).toContain('var(--bh-diagram-selection-ring)'); expect(host.querySelector('[data-minimap-node=n] path, [data-minimap-node=n] rect')?.getAttribute('fill')).toBe('blue');
  canvas.destroy(); host.remove();
});

it('merges string and nested array styles, preserves shared arrays and clears prior declarations', () => {
  const host = document.createElement('div'); document.body.append(host); const shared = [{ color: 'white' }];
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'n', label: 'Node', position: { x: 0, y: 0 }, width: 100, height: 50, style: ['background: red; color: black', shared, [false, null, shared, 'color: green !important']] }], edges: [] }, { minimap: { geometryMode: 'vue-flow' } });
  Object.defineProperties(host.querySelector('.graphkit-canvas')!, { clientWidth: { value: 600 }, clientHeight: { value: 400 } }); canvas.setViewport({ x: 0, y: 0, zoom: 1 });
  const node = host.querySelector<HTMLElement>('[data-node-id=n]')!; expect(node.style.color).toBe('green'); expect(node.style.getPropertyPriority('color')).toBe('important');
  expect(host.querySelector('[data-minimap-node=n] path, [data-minimap-node=n] rect')?.getAttribute('fill')).toBe('red');
  canvas.setGraph({ nodes: [{ id: 'n', label: 'Node', position: { x: 0, y: 0 }, width: 100, height: 50, style: 'background-color: blue' }], edges: [] });
  expect(node.style.color).toBe(''); expect(node.style.backgroundColor).toBe('blue'); expect(host.querySelector('[data-minimap-node=n] path, [data-minimap-node=n] rect')?.getAttribute('fill')).toBe('blue');
  const complex = '/* comment */ --note: "a;b:c"; background-color: rgb(1, 2, 3) !important; --image: url("data:image/png;base64,AA==")';
  canvas.setGraph({ nodes: [{ id: 'n', label: 'Node', position: { x: 0, y: 0 }, width: 100, height: 50, style: complex }], edges: [] });
  expect(node.style.getPropertyValue('--note')).toBe('"a;b:c"'); expect(node.style.getPropertyValue('--image')).toContain('data:image/png;base64,AA=='); expect(node.style.getPropertyPriority('background-color')).toBe('important');
  expect(host.querySelector('[data-minimap-node=n] path, [data-minimap-node=n] rect')?.getAttribute('fill')).toBe('rgb(1, 2, 3)'); expect(canvas.getSnapshot().nodes[0]!.style).toBe(complex);
  canvas.setGraph({ nodes: [{ id: 'n', label: 'Node', position: { x: 0, y: 0 }, width: 100, height: 50, style: 'color: red !important; color: blue' }], edges: [] });
  expect(node.style.color).toBe('red'); expect(node.style.getPropertyPriority('color')).toBe('important');
  const fallback = ['red', ['not-a-color']]; const markup = 'url("data:image/svg+xml,<svg></svg>")';
  canvas.setGraph({ nodes: [{ id: 'n', label: 'Node', position: { x: 0, y: 0 }, width: 100, height: 50, style: { backgroundColor: fallback, '--markup': markup } }], edges: [] });
  expect(node.style.backgroundColor).toBe('red'); expect(node.style.getPropertyValue('--markup')).toBe(markup); expect(host.querySelector('[data-minimap-node=n] path, [data-minimap-node=n] rect')?.getAttribute('fill')).toBe('red');
  const fallbackCycle: unknown[] = []; fallbackCycle.push(fallbackCycle);
  expect(() => canvas.setGraph({ nodes: [{ id: 'n', label: 'Node', position: { x: 0, y: 0 }, style: { color: fallbackCycle as never } }], edges: [] })).toThrow(/cyclic/i);
  canvas.setGraph({ nodes: [{ id: 'n', label: 'Node', position: { x: 0, y: 0 }, width: 100, height: 50, style: null }], edges: [] });
  expect(node.style.color).toBe(''); expect(host.querySelector('[data-minimap-node=n] path, [data-minimap-node=n] rect')?.getAttribute('fill')).toBe('var(--graphkit-minimap-node, var(--bh-diagram-node-fill))');
  const cyclic: unknown[] = []; cyclic.push(cyclic);
  expect(() => canvas.setGraph({ nodes: [{ id: 'n', label: 'Node', position: { x: 0, y: 0 }, style: cyclic as never }], edges: [] })).toThrow(/cyclic/i);
  expect(node.style.color).toBe(''); canvas.destroy(); host.remove();
});

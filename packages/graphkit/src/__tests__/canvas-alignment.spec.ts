// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

function pointer(type: string, x: number, y: number) {
  const event = new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y });
  Object.defineProperty(event, 'pointerId', { value: 7 });
  return event;
}

describe('canvas alignment', () => {
  it('does not apply the drag delta twice to extent constraints when no guide matches', () => {
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'moving', label: 'Moving', position: { x: 0, y: 0 }, width: 10, height: 10, extent: [[0, 0], [100, 100]] }], edges: [] }, { alignment: { tolerance: 5, snap: true } });
    try {
      const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; const node = host.querySelector<HTMLElement>('[data-node-id=moving]')!;
      node.dispatchEvent(pointer('pointerdown', 0, 0)); root.dispatchEvent(pointer('pointermove', 80, 0));
      expect(node.style.left).toBe('80px'); expect(host.querySelector('[data-alignment-guide]')).toBeNull();
      root.dispatchEvent(pointer('pointerup', 80, 0)); expect(canvas.getSnapshot().nodes[0]!.position.x).toBe(80);
    } finally { canvas.destroy(); host.remove(); }
  });
  it.each([true, false])('draws guides through the actual dragged node when snapping is %s', snap => {
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, { nodes: [
      { id: 'moving', label: 'Moving', position: { x: -10, y: 0 }, width: 10, height: 10 },
      { id: 'x', label: 'X', position: { x: 1, y: 100 }, width: 10, height: 10 },
      { id: 'y', label: 'Y', position: { x: 100, y: 4 }, width: 10, height: 10 },
    ], edges: [] }, { alignment: { tolerance: 5, snap } });
    try {
      const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; const node = host.querySelector<HTMLElement>('[data-node-id=moving]')!;
      node.dispatchEvent(pointer('pointerdown', -10, 0)); root.dispatchEvent(pointer('pointermove', 0, 0));
      expect(node.style.left).toBe(snap ? '1px' : '0px'); expect(node.style.top).toBe(snap ? '-1px' : '0px');
      expect(host.querySelector('[data-alignment-guide=x]')?.getAttribute('y1')).toBe(snap ? '-1' : '0');
      expect(host.querySelector('[data-alignment-guide=y]')?.getAttribute('x1')).toBe(snap ? '1' : '0');
      root.dispatchEvent(pointer('pointercancel', 0, 0)); expect(host.querySelector('[data-alignment-guide]')).toBeNull();
    } finally { canvas.destroy(); host.remove(); }
  });
  it('keeps the accepted guide and removes the axis blocked by the node extent', () => {
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, { nodes: [
      { id: 'moving', label: 'Moving', position: { x: -10, y: 0 }, width: 10, height: 10, extent: [[-20, 0], [1000, 1000]] },
      { id: 'x', label: 'X', position: { x: 1, y: 100 }, width: 10, height: 10 },
      { id: 'y', label: 'Y', position: { x: 100, y: 4 }, width: 10, height: 10 },
    ], edges: [] }, { alignment: { tolerance: 5, snap: true } });
    try {
      const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; const node = host.querySelector<HTMLElement>('[data-node-id=moving]')!;
      node.dispatchEvent(pointer('pointerdown', -10, 0)); root.dispatchEvent(pointer('pointermove', 0, 0));
      expect(node.style.left).toBe('1px'); expect(node.style.top).toBe('0px');
      expect(host.querySelector('[data-alignment-guide=x]')?.getAttribute('y1')).toBe('0'); expect(host.querySelector('[data-alignment-guide=y]')).toBeNull();
    } finally { canvas.destroy(); host.remove(); }
  });
  it('cleans the guide when a move listener destroys the canvas synchronously', () => {
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, { nodes: [
      { id: 'moving', label: 'Moving', position: { x: -10, y: 0 }, width: 10, height: 10 },
      { id: 'x', label: 'X', position: { x: 1, y: 100 }, width: 10, height: 10 },
      { id: 'y', label: 'Y', position: { x: 100, y: 4 }, width: 10, height: 10 },
    ], edges: [] }, { alignment: { tolerance: 5, snap: true } });
    try {
      canvas.on('move', event => { if (event.type === 'progress') canvas.destroy(); });
      const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; const node = host.querySelector<HTMLElement>('[data-node-id=moving]')!;
      node.dispatchEvent(pointer('pointerdown', -10, 0)); root.dispatchEvent(pointer('pointermove', 0, 0));
      expect(host.querySelector('[data-alignment-guide]')).toBeNull();
    } finally { canvas.destroy(); host.remove(); }
  });
  it('shows a guide while dragging, snaps to it and removes it after commit', () => {
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, { nodes: [
      { id: 'a', label: 'A', position: { x: 90, y: 0 }, width: 100, height: 40 },
      { id: 'b', label: 'B', position: { x: 200, y: 100 }, width: 100, height: 40 },
    ], edges: [] }, { alignment: { tolerance: 5, snap: true } });
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
    host.querySelector<HTMLElement>('[data-node-id="a"]')!.dispatchEvent(pointer('pointerdown', 90, 0));
    root.dispatchEvent(pointer('pointermove', 96, 0));
    expect(host.querySelector('[data-alignment-guide="x"]')?.getAttribute('x1')).toBe('200');
    root.dispatchEvent(pointer('pointerup', 96, 0));
    expect(canvas.getSnapshot().nodes[0]!.position.x).toBe(100);
    expect(host.querySelector('[data-alignment-guide="x"]')).toBeNull();
    canvas.destroy(); host.remove();
  });
  it('removes guides and restores position after cancellation', () => {
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, { nodes: [
      { id: 'a', label: 'A', position: { x: 90, y: 0 }, width: 100, height: 40 },
      { id: 'b', label: 'B', position: { x: 200, y: 100 }, width: 100, height: 40 },
    ], edges: [] }, { alignment: { tolerance: 5 } });
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
    host.querySelector<HTMLElement>('[data-node-id="a"]')!.dispatchEvent(pointer('pointerdown', 90, 0));
    root.dispatchEvent(pointer('pointermove', 96, 0));
    expect(host.querySelector('[data-alignment-guide="x"]')).not.toBeNull();
    root.dispatchEvent(pointer('pointercancel', 96, 0));
    expect(canvas.getSnapshot().nodes[0]!.position.x).toBe(90);
    expect(host.querySelector('[data-alignment-guide="x"]')).toBeNull();
    canvas.destroy(); host.remove();
  });
  it('does not snap a moved group to its own descendants', () => {
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, { nodes: [
      { id: 'group', label: 'Group', position: { x: 0, y: 0 }, width: 200, height: 100, group: { expanded: true } },
      { id: 'child', label: 'Child', parentId: 'group', position: { x: 4, y: 4 }, width: 30, height: 30 },
    ], edges: [] }, { alignment: { tolerance: 10 } });
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
    const group = host.querySelector<HTMLElement>('[data-node-id="group"]')!;
    group.dispatchEvent(pointer('pointerdown', 0, 0)); root.dispatchEvent(pointer('pointermove', 4, 4));
    expect(host.querySelector('[data-alignment-guide]')).toBeNull();
    root.dispatchEvent(pointer('pointerup', 4, 4));
    expect(canvas.getSnapshot().nodes[0]!.position).toEqual({ x: 4, y: 4 });
    canvas.destroy(); host.remove();
  });
  it('aligns selected nested nodes via a host command without moving their parent', () => {
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, { nodes: [
      { id: 'group', label: 'Group', position: { x: 100, y: 30 }, width: 300, height: 200, group: { expanded: true } },
      { id: 'a', label: 'A', parentId: 'group', position: { x: 20, y: 20 }, width: 30, height: 20, selected: true },
      { id: 'b', label: 'B', parentId: 'group', position: { x: 80, y: 60 }, width: 20, height: 20, selected: true },
    ], edges: [] });
    expect(canvas.alignSelected('left')).toBe('committed');
    expect(canvas.getSnapshot().nodes.map((node) => node.position)).toEqual([{ x: 100, y: 30 }, { x: 20, y: 20 }, { x: 20, y: 60 }]);
    canvas.destroy(); host.remove();
  });
  it('does not report a rejected controlled alignment as committed', () => {
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, { nodes: [
      { id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 20, height: 20, selected: true },
      { id: 'b', label: 'B', position: { x: 100, y: 50 }, width: 20, height: 20, selected: true },
    ], edges: [] }, { controlled: { nodes: true }, onChange: () => false });
    expect(canvas.alignSelected('left')).toBe('cancelled');
    expect(canvas.getSnapshot().nodes[1]!.position.x).toBe(100);
    canvas.destroy(); host.remove();
  });
  it('aligns nested origins in absolute coordinates at a non-default viewport', () => {
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, { nodes: [
      { id: 'g', label: 'G', position: { x: 100, y: 100 }, width: 200, height: 150, group: { expanded: true } },
      { id: 'a', label: 'A', parentId: 'g', position: { x: 50, y: 40 }, origin: [0.5, 0.5], width: 40, height: 20, selected: true },
      { id: 'b', label: 'B', position: { x: 220, y: 60 }, width: 30, height: 20, selected: true },
    ], edges: [] });
    canvas.setViewport({ x: 70, y: -20, zoom: 2 });
    expect(canvas.alignSelected('left')).toBe('committed');
    expect(canvas.getNodeBounds('a')?.x).toBe(130); expect(canvas.getNodeBounds('b')?.x).toBe(130);
    expect(canvas.getSnapshot().nodes.find(node => node.id === 'a')?.position).toEqual({ x: 50, y: 40 });
    canvas.destroy(); host.remove();
  });
  it('does not move a selected descendant twice when aligning its selected parent', () => {
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, { nodes: [
      { id: 'g', label: 'G', position: { x: 100, y: 100 }, width: 200, height: 150, selected: true, group: { expanded: true } },
      { id: 'a', label: 'A', parentId: 'g', position: { x: 20, y: 40 }, width: 30, height: 20, selected: true },
      { id: 'b', label: 'B', position: { x: 0, y: 60 }, width: 30, height: 20, selected: true },
    ], edges: [] });
    expect(canvas.alignSelected('left')).toBe('committed');
    expect(canvas.getNodeBounds('a')?.x).toBe(20);
    expect(canvas.getSnapshot().nodes.find(node => node.id === 'a')?.position.x).toBe(20);
    canvas.destroy(); host.remove();
  });
  it('honors parent extent when a requested alignment lies outside it', () => {
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, { nodes: [
      { id: 'g', label: 'G', position: { x: 100, y: 100 }, width: 200, height: 150, group: { expanded: true } },
      { id: 'a', label: 'A', parentId: 'g', position: { x: 50, y: 40 }, extent: 'parent', width: 30, height: 20, selected: true },
      { id: 'b', label: 'B', position: { x: 0, y: 60 }, width: 30, height: 20, selected: true },
    ], edges: [] });
    expect(canvas.alignSelected('left')).toBe('committed'); expect(canvas.getNodeBounds('a')?.x).toBe(100);
    canvas.destroy(); host.remove();
  });
  it('reports controlled acceptance only after the host syncs the proposal', () => {
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, { nodes: [
      { id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 20, height: 20, selected: true },
      { id: 'b', label: 'B', position: { x: 100, y: 50 }, width: 20, height: 20, selected: true },
    ], edges: [] }, { controlled: { nodes: true }, onChange: next => canvas.setGraph(next) });
    expect(canvas.alignSelected('left')).toBe('committed'); expect(canvas.getNodeBounds('b')?.x).toBe(0);
    canvas.destroy(); host.remove();
  });

  it('aligns branches sharing unselected ancestors while ignoring descendants of a selected ancestor', () => {
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, { nodes: [
      { id: 'g0', label: 'G0', position: { x: 100, y: 20 }, group: { expanded: true }, width: 500, height: 400 },
      { id: 'g1', label: 'G1', parentId: 'g0', position: { x: 10, y: 20 }, group: { expanded: true }, width: 400, height: 300 },
      { id: 'g2', label: 'G2', parentId: 'g1', position: { x: 10, y: 20 }, group: { expanded: true }, width: 300, height: 200 },
      { id: 'a', label: 'A', parentId: 'g2', position: { x: 30, y: 20 }, width: 20, height: 20, selected: true },
      { id: 'b', label: 'B', parentId: 'g2', position: { x: 80, y: 50 }, width: 20, height: 20, selected: true },
      { id: 'selected-group', label: 'Selected', position: { x: 300, y: 10 }, group: { expanded: true }, width: 200, height: 100, selected: true },
      { id: 'selected-child', label: 'Nested', parentId: 'selected-group', position: { x: 50, y: 20 }, width: 20, height: 20, selected: true },
    ], edges: [] }, { jumps: false });
    expect(canvas.alignSelected('left')).toBe('committed');
    expect(canvas.getNodeBounds('a')?.x).toBe(150); expect(canvas.getNodeBounds('b')?.x).toBe(150);
    expect(canvas.getNodeBounds('selected-group')?.x).toBe(150);
    expect(canvas.getSnapshot().nodes.find(node => node.id === 'selected-child')?.position.x).toBe(50);
    canvas.destroy(); host.remove();
  });
  it('retains repeated inherited parent reads when the host installs a prototype getter', () => {
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, { nodes: [
      { id: 'g', label: 'G', position: { x: 0, y: 0 }, group: { expanded: true }, width: 200, height: 100 },
      { id: 'a', label: 'A', parentId: 'g', position: { x: 20, y: 20 }, width: 20, height: 20, selected: true },
      { id: 'b', label: 'B', parentId: 'g', position: { x: 70, y: 40 }, width: 20, height: 20, selected: true },
    ], edges: [] }, { jumps: false });
    const prior = Object.getOwnPropertyDescriptor(Object.prototype, 'parentId'); let reads = 0;
    Object.defineProperty(Object.prototype, 'parentId', { configurable: true, get() { if ((this as { id?: string }).id === 'g') reads++; return undefined; } });
    try { expect(canvas.alignSelected('left')).toBe('committed'); expect(reads).toBeGreaterThanOrEqual(2); }
    finally { if (prior) Object.defineProperty(Object.prototype, 'parentId', prior); else delete (Object.prototype as { parentId?: unknown }).parentId; canvas.destroy(); host.remove(); }
  });



});

// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';

const counters = vi.hoisted(() => ({ stacking: 0, projection: 0, occluders: 0 }));
vi.mock('../stacking.js', async (importOriginal) => {
  const original = await importOriginal<typeof import('../stacking.js')>();
  return {
    ...original,
    resolveWorkflowStacking: (
      ...args: Parameters<typeof original.resolveWorkflowStacking>
    ) => {
      counters.stacking++;
      return original.resolveWorkflowStacking(...args);
    },
  };
});
vi.mock('../stacking-projection.js', async (importOriginal) => {
  const original = await importOriginal<typeof import('../stacking-projection.js')>();
  return { ...original, createWorkflowStackingProjection: (...args: Parameters<typeof original.createWorkflowStackingProjection>) => { counters.projection++; return original.createWorkflowStackingProjection(...args); } };
});
vi.mock('../control-occlusion.js', async (importOriginal) => {
  const original =
    await importOriginal<typeof import('../control-occlusion.js')>();
  return {
    ...original,
    createWorkflowControlOcclusion: (
      ...args: Parameters<typeof original.createWorkflowControlOcclusion>
    ) => {
      const instance = original.createWorkflowControlOcclusion(...args);
      const setNodes = instance.setNodes;
      return {
        ...instance,
        setNodes: (...values: Parameters<typeof setNodes>) => {
          counters.occluders++;
          return setNodes(...values);
        },
      };
    },
  };
});
import { createWorkflowCanvas } from '../canvas.js';

afterEach(() => document.body.replaceChildren());
const graph = () => ({
  nodes: [
    { id: 'a', label: 'A', position: { x: 0, y: 0 }, selected: false },
    { id: 'b', label: 'B', position: { x: 300, y: 0 }, selected: false },
  ],
  edges: [{ id: 'ab', source: 'a', target: 'b' }],
});

it('does not recompute stacking or occluder index for hover, focus or trace-only changes', () => {
  const host = document.createElement('div');
  document.body.append(host);
  const canvas = createWorkflowCanvas(host, graph(), { jumps: false });
  try {
    const node = host.querySelector<HTMLElement>('[data-node-id="a"]')!;
    const edge = host.querySelector<SVGElement>('[data-edge-hit="ab"]')!;
    const before = { ...counters };
    const snapshot = canvas.getSnapshot();
    node.dispatchEvent(new MouseEvent('pointerenter', { bubbles: false }));
    expect(host.querySelector('[data-edge-id="ab"]')).not.toBeNull();
    edge.focus();
    expect(document.activeElement).toBe(edge);
    canvas.trace('a', { direction: 'out', depth: 'all' });
    expect(
      host.querySelector('[data-node-id="a"]')?.getAttribute('data-traced'),
    ).toBe('true');
    canvas.clearTrace();
    node.dispatchEvent(new MouseEvent('pointerleave', { bubbles: false }));
    expect(document.activeElement).toBe(edge);
    expect(canvas.getSnapshot()).toEqual(snapshot);
    expect(counters.stacking).toBe(before.stacking);
    expect(counters.occluders).toBe(before.occluders);
  } finally {
    canvas.destroy();
  }
});

it('invalidates stacking for selection and z changes, and control geometry for node movement', () => {
  const host = document.createElement('div');
  document.body.append(host);
  const canvas = createWorkflowCanvas(host, graph(), { jumps: false });
  try {
    let before = { ...counters };
    canvas.graphState.updateNode('a', { selected: true });
    expect(counters.stacking).toBeGreaterThan(before.stacking);
    before = { ...counters };
    canvas.graphState.updateNode('b', { zIndex: 30 });
    expect(counters.stacking).toBeGreaterThan(before.stacking);
    expect(canvas.getEdgeStackingLevel('ab')).toBeDefined();
    before = { ...counters };
    canvas.graphState.updateNode('b', { position: { x: 350, y: 0 } });
    expect(counters.occluders).toBeGreaterThan(before.occluders);
    expect(canvas.getNodeBounds('b')?.x).toBe(350);
  } finally {
    canvas.destroy();
  }
});

it('invalidates ranks when a host overlay mounts, changes level and unmounts', () => {
  const host = document.createElement('div');
  document.body.append(host);
  const canvas = createWorkflowCanvas(host, graph(), { jumps: false });
  const overlay = canvas.createOverlayRenderer();
  try {
    let before = counters.projection;
    const graphStacking = counters.stacking;
    const node = host.querySelector<HTMLElement>('[data-node-id="a"]')!;
    const placement = {
      bounds: { x: 5, y: 5, width: 40, height: 20 },
      zIndex: -1,
    };
    overlay.mount(
      'a',
      'toolbar',
      (container) => {
        const button = document.createElement('button');
        container.append(button);
        return { update() {}, dispose() {} };
      },
      {},
      placement,
    );
    expect(counters.projection).toBeGreaterThan(before);
    expect(counters.stacking).toBe(graphStacking);
    const button = host.querySelector<HTMLButtonElement>(
      '[data-workflow-control-key="toolbar"] button',
    )!;
    const wrapper = button.closest<HTMLElement>('[data-workflow-control-owner]')!;
    expect(Number(wrapper.style.zIndex)).toBeLessThan(Number(node.style.zIndex));
    button.focus();
    before = counters.projection;
    overlay.update('a', 'toolbar', {}, { ...placement, zIndex: 9 });
    expect(counters.projection).toBeGreaterThan(before);
    expect(counters.stacking).toBe(graphStacking);
    expect(Number(wrapper.style.zIndex)).toBeGreaterThan(Number(node.style.zIndex));
    expect(document.activeElement).toBe(button);
    before = counters.projection;
    overlay.remove('a', 'toolbar');
    expect(counters.projection).toBeGreaterThan(before);
    expect(counters.stacking).toBe(graphStacking);
    expect(wrapper.isConnected).toBe(false);
    expect(Number(node.style.zIndex)).toBe(2);
  } finally {
    overlay.destroy();
    canvas.destroy();
  }
});

it('invalidates geometry for resize, reparenting and visibility changes', () => {
  const host = document.createElement('div');
  document.body.append(host);
  const canvas = createWorkflowCanvas(
    host,
    {
      nodes: [
        {
          id: 'g',
          label: 'Group',
          group: { expanded: true },
          position: { x: 0, y: 0 },
          width: 400,
          height: 200,
        },
        {
          id: 'a',
          label: 'A',
          position: { x: 20, y: 20 },
          width: 40,
          height: 40,
        },
      ],
      edges: [],
    },
    { jumps: false },
  );
  try {
    let before = { ...counters };
    canvas.graphState.updateNode('a', { width: 60, height: 45 });
    expect(counters.occluders).toBeGreaterThan(before.occluders);
    expect(canvas.getNodeBounds('a')).toMatchObject({ width: 60, height: 45 });
    before = { ...counters };
    canvas.graphState.updateNode('a', { parentId: 'g' });
    expect(counters.stacking).toBeGreaterThan(before.stacking);
    before = { ...counters };
    canvas.graphState.updateNode('a', { hidden: true });
    expect(counters.occluders).toBeGreaterThan(before.occluders);
    expect(host.querySelector('[data-node-id="a"]')).toBeNull();
    expect(canvas.getSnapshot().nodes).toHaveLength(2);
    before = { ...counters };
    canvas.graphState.updateNode('a', { hidden: false });
    expect(counters.occluders).toBeGreaterThan(before.occluders);
    expect(host.querySelector('[data-node-id="a"]')).not.toBeNull();
  } finally {
    canvas.destroy();
  }
});

it('retains correct stacking when a host overlay mounts during a reentrant graph update', () => {
  const host = document.createElement('div');
  document.body.append(host);
  const canvas = createWorkflowCanvas(host, graph(), { jumps: false });
  const overlay = canvas.createOverlayRenderer();
  let once = false;
  canvas.on('change', () => {
    if (once) return;
    once = true;
    overlay.mount(
      'a',
      'toolbar',
      (container) => {
        const button = document.createElement('button');
        container.append(button);
        return { update() {}, dispose() {} };
      },
      {},
      { bounds: { x: 0, y: 0, width: 30, height: 20 }, zIndex: 5 },
    );
    canvas.graphState.updateNode('b', { zIndex: 20 });
  });
  try {
    canvas.graphState.updateNode('a', { selected: true });
    const node = host.querySelector<HTMLElement>('[data-node-id="b"]')!;
    const button = host.querySelector<HTMLButtonElement>(
      '[data-workflow-control-key="toolbar"] button',
    )!;
    expect(node.style.zIndex).not.toBe('');
    expect(canvas.getSnapshot().nodes[1]!.zIndex).toBe(20);
    button.focus();
    expect(document.activeElement).toBe(button);
  } finally {
    overlay.destroy();
    canvas.destroy();
  }
});

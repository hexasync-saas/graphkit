// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '../index';

const hosts: HTMLElement[] = [];
afterEach(() => hosts.splice(0).forEach((host) => host.remove()));

function mount() {
  const host = document.createElement('div');
  document.body.append(host);
  hosts.push(host);
  const canvas = createWorkflowCanvas(host, {
    nodes: [
      { id: 'a', label: 'A', position: { x: 10, y: 20 } },
      { id: 'b', label: 'B', position: { x: 250, y: 20 } },
    ],
    edges: [{ id: 'ab', source: 'a', target: 'b' }],
  });
  return { host, canvas };
}

describe('canvas graph updates', () => {
  it('keeps surviving DOM identity and focus while updating node, shape and edge details', () => {
    const { host, canvas } = mount();
    const node = host.querySelector<HTMLElement>('[data-node-id="a"]')!;
    const path = host.querySelector<SVGPathElement>('[data-edge-id="ab"]')!;
    const external = document.createElement('i'); external.textContent = 'host content'; node.append(external);
    node.focus();
    canvas.setGraph({ nodes: [
      { id: 'b', label: 'New B', position: { x: 250, y: 20 } },
      { id: 'a', label: 'New A', position: { x: 40, y: 50 }, shape: 'diamond' },
    ], edges: [{ id: 'ab', source: 'a', target: 'b', label: 'Retry', variant: 'failure' }] });
    expect(host.querySelector('[data-node-id="a"]')).toBe(node);
    expect(host.querySelector('[data-edge-id="ab"]')).toBe(path);
    expect(node.contains(external)).toBe(true);
    expect(document.activeElement).toBe(node);
    expect(node.textContent).toContain('New A');
    expect(node.getAttribute('aria-label')).toContain('New B');
    expect(node.querySelector('[data-node-shape]')).not.toBeNull();
    expect(path.getAttribute('stroke-dasharray')).toBe('5 4');
    const label = host.querySelector('[data-edge-label="ab"]');
    canvas.setGraph({ nodes: [
      { id: 'a', label: 'Final A', position: { x: 60, y: 70 } },
      { id: 'b', label: 'New B', position: { x: 250, y: 20 } },
    ], edges: [{ id: 'ab', source: 'a', target: 'b', label: 'Done' }] });
    expect(host.querySelector('[data-edge-label="ab"]')).toBe(label);
    expect(label?.textContent).toBe('Done');
    expect(node.querySelector('[data-node-shape]')).toBeNull();
    expect(path.hasAttribute('stroke-dasharray')).toBe(false);
    expect(node.style.left).toBe('60px');
    canvas.destroy();
  });

  it('keeps an active drag across unrelated updates and starts later drags from the latest position', () => {
    const { host, canvas } = mount();
    const node = host.querySelector<HTMLElement>('[data-node-id="a"]')!;
    canvas.graphState.updateNode('a', { position: { x: 50, y: 20 } });
    node.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 0, clientY: 0 }));
    node.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 20, clientY: 0 }));
    canvas.graphState.updateNode('b', { label: 'Changed while dragging' });
    node.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientX: 20, clientY: 0 }));
    expect(canvas.getSnapshot().nodes.find((item) => item.id === 'a')?.position.x).toBe(70);
    canvas.destroy();
  });

  it('preserves focus on interactive host content during node reorder', () => {
    const { host, canvas } = mount();
    const node = host.querySelector<HTMLElement>('[data-node-id="a"]')!;
    const button = document.createElement('button'); button.textContent = 'Host action'; node.append(button); button.focus();
    const graph = canvas.getSnapshot();
    canvas.setGraph({ ...graph, nodes: [...graph.nodes].reverse() });
    expect(host.querySelector('[data-node-id="a"]')).toBe(node);
    expect(document.activeElement).toBe(button);
    canvas.destroy();
  });
  it('updates existing nodes and replaces added and removed nodes and edges', () => {
    const { host, canvas } = mount();
    const graph = {
      nodes: [
        { id: 'a', label: 'Updated', position: { x: 60, y: 70 } },
        { id: 'c', label: 'C', position: { x: 400, y: 90 } },
      ],
      edges: [{ id: 'ac', source: 'a', target: 'c' }],
    };
    canvas.setGraph(graph);
    const node = host.querySelector<HTMLElement>('[data-node-id="a"]')!;
    expect(node.textContent).toContain('Updated');
    expect(node.style.left).toBe('60px');
    expect(node.style.top).toBe('70px');
    expect(host.querySelector('[data-node-id="b"]')).toBeNull();
    expect(host.querySelector('[data-node-id="c"]')?.textContent).toContain('C');
    expect(host.querySelector('[data-edge-id="ab"]')).toBeNull();
    expect(host.querySelector('[data-edge-id="ac"]')).not.toBeNull();
    expect(canvas.getSnapshot()).toEqual(graph);
    canvas.destroy();
  });

  it('isolates graph input and returned snapshots from subsequent mutations', () => {
    const { canvas } = mount();
    const graph = {
      nodes: [{ id: 'a', label: 'Original', position: { x: 1, y: 2 } }],
      edges: [{ id: 'loop', source: 'a', target: 'a' }],
    };
    const copy = structuredClone(graph);
    canvas.setGraph(graph);
    expect(graph).toEqual(copy);
    graph.nodes[0]!.position.x = 999;
    graph.edges[0]!.target = 'changed';
    expect(canvas.getSnapshot()).toEqual(copy);
    const snapshot = canvas.getSnapshot();
    expect(snapshot).not.toBe(graph);
    expect(snapshot.nodes[0]).not.toBe(graph.nodes[0]);
    expect(snapshot.nodes[0]?.position).not.toBe(graph.nodes[0]?.position);
    canvas.destroy();
  });

  it('preserves the viewport across updates and keeps instances independent', () => {
    const first = mount();
    const second = mount();
    const root = first.host.querySelector<HTMLElement>('.graphkit-canvas')!;
    const scene = root.querySelector<HTMLElement>('[data-workflow-scene]')!;
    root.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, clientX: 100, clientY: 100, bubbles: true, cancelable: true }));
    const before = scene.style.transform;
    first.canvas.setGraph({ nodes: [{ id: 'new', label: 'New', position: { x: 0, y: 0 } }], edges: [] });
    expect(root.querySelector<HTMLElement>('[data-workflow-scene]')!.style.transform).toBe(before);
    expect(second.host.querySelector('[data-node-id="a"]')).not.toBeNull();
    expect(second.host.querySelector('[data-node-id="new"]')).toBeNull();
    expect(second.canvas.getSnapshot().nodes.map((node) => node.id)).toEqual(['a', 'b']);
    first.canvas.destroy();
    second.canvas.destroy();
  });

  it('preserves surviving selection and rejects invalid graph updates without changing state', () => {
    const { host, canvas } = mount();
    host.querySelector<HTMLElement>('[data-node-id="a"]')!.click();
    const graph = canvas.getSnapshot();
    canvas.setGraph(graph);
    expect(host.querySelector('[data-node-id="a"]')?.getAttribute('aria-selected')).toBe('true');
    expect(() => canvas.setGraph({ nodes: [graph.nodes[0]!, graph.nodes[0]!], edges: [] })).toThrow();
    expect(() => canvas.setGraph({ nodes: [graph.nodes[0]!], edges: [{ id: 'bad', source: 'a', target: '' }] })).toThrow();
    expect(canvas.getSnapshot()).toEqual(graph);
    expect(host.querySelector('[data-node-id="a"]')?.getAttribute('aria-selected')).toBe('true');
    canvas.destroy();
  });

  it('retains dangling edges with a diagnostic and renders them when the endpoint arrives', () => {
    const host = document.createElement('div'); document.body.append(host);
    const diagnostic = vi.fn();
    const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }], edges: [{ id: 'edge', source: 'a', target: 'b' }] }, { onDiagnostic: diagnostic });
    expect(canvas.getSnapshot().edges).toHaveLength(1);
    expect(diagnostic).toHaveBeenCalledWith(expect.objectContaining({ code: 'EDGE_TARGET_MISSING', elementId: 'edge' }));
    expect(host.querySelector('[data-edge-id="edge"]')).toBeNull();
    canvas.graphState.addNode({ id: 'b', label: 'B', position: { x: 300, y: 0 } });
    expect(host.querySelector('[data-edge-id="edge"]')).not.toBeNull();
    canvas.destroy(); host.remove();
  });

  it('removes the mounted surface when an initial diagnostic listener throws', () => {
    const host = document.createElement('div'); document.body.append(host);
    expect(() => createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }], edges: [{ id: 'edge', source: 'a', target: 'b' }] }, { onDiagnostic: () => { throw new Error('diagnostic failed'); } })).toThrow('diagnostic failed');
    expect(host.querySelector('.graphkit-canvas')).toBeNull();
    host.remove();
  });

  it('keeps hidden elements in the graph while omitting them from the displayed scene and trace', () => {
    const host = document.createElement('div'); document.body.append(host);
    const graph = { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 300, y: 0 }, hidden: true }], edges: [{ id: 'ab', source: 'a', target: 'b' }] };
    const canvas = createWorkflowCanvas(host, graph);
    expect(canvas.getSnapshot().nodes).toHaveLength(2);
    expect(host.querySelector('[data-node-id="b"]')).toBeNull();
    expect(host.querySelector('[data-edge-id="ab"]')).toBeNull();
    expect(canvas.search('b')).toHaveLength(1);
    expect(canvas.focusNode('b')).toBe(false);
    expect(canvas.trace('a', { direction: 'out', depth: 'all' })?.nodes.has('b')).toBe(false);
    canvas.setGraph({ ...graph, nodes: graph.nodes.map((node) => ({ ...node, hidden: false })) });
    expect(host.querySelector('[data-edge-id="ab"]')).not.toBeNull();
    canvas.destroy(); host.remove();
  });

  it('notifies subscribers of updates and stops notifying after unsubscribe or destroy', () => {
    const { host, canvas } = mount();
    const listener = vi.fn();
    const unsubscribe = canvas.on('change', listener);
    canvas.setGraph({ nodes: [], edges: [] });
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    canvas.setGraph({ nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }], edges: [] });
    expect(listener).toHaveBeenCalledTimes(1);
    const active = vi.fn();
    canvas.on('change', active);
    canvas.destroy();
    host.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(active).not.toHaveBeenCalled();
    expect(() => unsubscribe()).not.toThrow();
  });
});

it('continues publishing full measurement sets through the public lifecycle hook on graph changes', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }], edges: [] });
  const previous = canvas.lifecycle.setNodeMeasurements.bind(canvas.lifecycle);
  const observed: string[][] = [];
  canvas.lifecycle.setNodeMeasurements = measurements => { observed.push(measurements.map(node => node.id)); previous(measurements); };
  canvas.setGraph({ nodes: [{ id: 'b', label: 'B', position: { x: 10, y: 0 } }], edges: [] });
  expect(observed.length).toBeGreaterThan(0);
  expect(observed.every(ids => ids.length === 1 && ids[0] === 'b')).toBe(true);
  canvas.destroy(); host.remove();
});

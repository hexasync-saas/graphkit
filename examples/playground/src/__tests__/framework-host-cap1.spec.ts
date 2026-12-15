// @vitest-environment jsdom
/**
 * SPEC CAP-1: F01–F09 graph and state cases run in the plain JavaScript, Vue and React hosts.
 * Every case uses only the public host contract (mount, ready, canvas, update, dispose), the public WorkflowCanvas API,
 * public canvas options and the rendered DOM.
 * The hosts are imported statically, so the canvas source is transformed once at collection, not inside a case.
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { WorkflowCanvasGraph, WorkflowCanvasOptions } from '@beehexa/graphkit';
import { mountJavaScriptHost, mountReactHost, mountVueHost, type FrameworkCanvasHost } from '../../demo/framework-hosts';

type Mount = (container: HTMLElement, graph: WorkflowCanvasGraph, options: WorkflowCanvasOptions) => FrameworkCanvasHost;
const hosts = [['JavaScript', mountJavaScriptHost], ['Vue', mountVueHost], ['React', mountReactHost]] as const satisfies readonly (readonly [string, Mount])[];

const base: WorkflowCanvasGraph = {
  nodes: [
    { id: 'fetch', label: 'Fetch', position: { x: 0, y: 0 } },
    { id: 'save', label: 'Save', position: { x: 240, y: 0 } },
  ],
  edges: [{ id: 'fetch-save', source: 'fetch', target: 'save' }],
};
const nested: WorkflowCanvasGraph = {
  nodes: [
    { id: 'outer', label: 'Outer', position: { x: 0, y: 0 }, width: 520, height: 360, group: { expanded: true } },
    { id: 'inner', label: 'Inner', parentId: 'outer', position: { x: 40, y: 80 }, width: 300, height: 200, group: { expanded: true } },
    { id: 'step', label: 'Step', parentId: 'inner', position: { x: 40, y: 80 } },
  ],
  edges: [],
};

const grouped: WorkflowCanvasGraph = {
  nodes: [
    { id: 'stage', label: 'Stage', position: { x: 0, y: 0 }, width: 520, height: 240, group: { expanded: true } },
    ...base.nodes.map(item => ({ ...item, position: { x: item.position.x + 600, y: 0 } })),
  ],
  edges: base.edges,
};
const parentOf = (graph: WorkflowCanvasGraph, id: string) => graph.nodes.find(item => item.id === id)?.parentId;

const mounted: { host: FrameworkCanvasHost; container: HTMLElement }[] = [];
async function mount(create: Mount, graph: WorkflowCanvasGraph, options: WorkflowCanvasOptions = {}) {
  const container = document.createElement('div'); document.body.append(container);
  const host = create(container, graph, options); mounted.push({ host, container });
  await host.ready;
  return { host, container, canvas: host.canvas! };
}
afterEach(async () => {
  for (const { host, container } of mounted.splice(0)) { await host.dispose().catch(() => undefined); container.remove(); }
});

const nodeIds = (root: ParentNode) => [...root.querySelectorAll<HTMLElement>('[data-node-id]')].map(node => node.dataset.nodeId).sort();
const node = (root: ParentNode, id: string) => root.querySelector<HTMLElement>(`[data-node-id="${id}"]`);
const edge = (root: ParentNode, id: string) => root.querySelector(`[data-edge-hit="${id}"]`);

describe.each(hosts)('CAP-1 graph and state in the %s host', (_name, create) => {
  it('creates the graph and exposes its nodes and edges for query', async () => {
    const { container } = await mount(create, base);
    expect(container.querySelector('.graphkit-canvas')).not.toBeNull();
    expect(nodeIds(container)).toEqual(['fetch', 'save']);
    expect(node(container, 'fetch')?.textContent).toContain('Fetch');
    expect(edge(container, 'fetch-save')).not.toBeNull();
  });

  it('mutates nodes, edges and groups through host updates', async () => {
    const { host, container } = await mount(create, base);
    await host.update({ nodes: [...base.nodes, { id: 'notify', label: 'Notify', position: { x: 480, y: 0 } }], edges: [...base.edges, { id: 'save-notify', source: 'save', target: 'notify' }] });
    expect(nodeIds(container)).toEqual(['fetch', 'notify', 'save']);
    expect(edge(container, 'save-notify')).not.toBeNull();
    await host.update({ nodes: base.nodes.map(item => item.id === 'save' ? { ...item, label: 'Store' } : item), edges: [] });
    expect(nodeIds(container)).toEqual(['fetch', 'save']);
    expect(node(container, 'save')?.textContent).toContain('Store');
    expect(edge(container, 'fetch-save')).toBeNull();
    await host.update({ nodes: [{ id: 'stage', label: 'Stage', position: { x: 0, y: 0 }, width: 520, height: 240, group: { expanded: true } }, ...base.nodes.map(item => ({ ...item, parentId: 'stage', position: { x: item.position.x + 20, y: 80 } }))], edges: base.edges });
    expect(nodeIds(container)).toEqual(['fetch', 'save', 'stage']);
    await host.update({ nodes: [{ id: 'stage', label: 'Stage', position: { x: 0, y: 0 }, width: 520, height: 240, group: { expanded: false } }, ...base.nodes.map(item => ({ ...item, parentId: 'stage', position: { x: item.position.x + 20, y: 80 } }))], edges: base.edges });
    expect(nodeIds(container)).toEqual(['stage']);
  });

  it('reports user changes to the host through onChange', async () => {
    const proposals: WorkflowCanvasGraph[] = [];
    const { container } = await mount(create, base, { onChange: next => { proposals.push(next); } });
    node(container, 'fetch')!.click();
    expect(proposals.at(-1)?.nodes.find(item => item.id === 'fetch')?.selected).toBe(true);
    expect(node(container, 'fetch')?.getAttribute('aria-selected')).toBe('true');
  });

  it('keeps controlled selection pending and applies only an accepted proposal', async () => {
    const proposals: WorkflowCanvasGraph[] = [];
    const { host, container } = await mount(create, base, { controlled: { nodes: true }, onChange: next => { proposals.push(next); } });
    node(container, 'fetch')!.click();
    expect(proposals).toHaveLength(1);
    expect(node(container, 'fetch')?.getAttribute('aria-selected')).toBe('false');
    // Rejected: the host does not apply the proposal, so the canvas keeps the owned state.
    await host.update(base);
    expect(node(container, 'fetch')?.getAttribute('aria-selected')).toBe('false');
    node(container, 'save')!.click();
    expect(proposals).toHaveLength(2);
    // Accepted: the host applies the proposal it received.
    await host.update(proposals[1]!);
    expect(node(container, 'save')?.getAttribute('aria-selected')).toBe('true');
    expect(node(container, 'fetch')?.getAttribute('aria-selected')).toBe('false');
  });

  it('restores a saved graph in a new host', async () => {
    const proposals: WorkflowCanvasGraph[] = [];
    const first = await mount(create, base, { onChange: next => { proposals.push(next); } });
    await first.host.update({ ...base, nodes: base.nodes.map(item => item.id === 'save' ? { ...item, label: 'Store' } : item) });
    node(first.container, 'save')!.click();
    const saved = JSON.stringify(proposals.at(-1));
    await first.host.dispose();
    expect(first.container.querySelector('.graphkit-canvas')).toBeNull();
    const second = await mount(create, JSON.parse(saved) as WorkflowCanvasGraph);
    expect(nodeIds(second.container)).toEqual(['fetch', 'save']);
    expect(node(second.container, 'save')?.textContent).toContain('Store');
    expect(node(second.container, 'save')?.getAttribute('aria-selected')).toBe('true');
    expect(edge(second.container, 'fetch-save')).not.toBeNull();
  });

  it('renders nested groups and hides descendants of a collapsed ancestor', async () => {
    const { host, container } = await mount(create, nested);
    expect(nodeIds(container)).toEqual(['inner', 'outer', 'step']);
    const collapse = (id: string) => ({ ...nested, nodes: nested.nodes.map(item => item.id === id ? { ...item, group: { expanded: false } } : item) });
    await host.update(collapse('inner'));
    expect(nodeIds(container)).toEqual(['inner', 'outer']);
    await host.update(collapse('outer'));
    expect(nodeIds(container)).toEqual(['outer']);
    await host.update(nested);
    expect(nodeIds(container)).toEqual(['inner', 'outer', 'step']);
  });
  it('returns the mutated graph from getSnapshot', async () => {
    const { host, canvas } = await mount(create, base);
    expect(canvas.getSnapshot().nodes.map(item => item.id).sort()).toEqual(['fetch', 'save']);
    await host.update({ nodes: [...base.nodes.map(item => item.id === 'save' ? { ...item, label: 'Store' } : item), { id: 'notify', label: 'Notify', position: { x: 480, y: 0 } }], edges: [{ id: 'save-notify', source: 'save', target: 'notify' }] });
    const snapshot = canvas.getSnapshot();
    expect(snapshot.nodes.map(item => item.id).sort()).toEqual(['fetch', 'notify', 'save']);
    expect(snapshot.nodes.find(item => item.id === 'save')?.label).toBe('Store');
    expect(snapshot.edges.map(item => item.id)).toEqual(['save-notify']);
  });

  it('emits change events to subscribers until they unsubscribe', async () => {
    const { canvas } = await mount(create, grouped);
    const events: WorkflowCanvasGraph[] = [];
    const unsubscribe = canvas.on('change', graph => { events.push(graph); });
    expect(canvas.changeParent('fetch', 'stage')).toBe('committed');
    expect(events).toHaveLength(1);
    expect(parentOf(events[0]!, 'fetch')).toBe('stage');
    unsubscribe();
    expect(canvas.changeParent('save', 'stage')).toBe('committed');
    expect(events).toHaveLength(1);
    expect(parentOf(canvas.getSnapshot(), 'save')).toBe('stage');
  });

  it('reparents a node into a group and back out with changeParent', async () => {
    const { canvas } = await mount(create, grouped);
    expect(canvas.changeParent('fetch', 'stage')).toBe('committed');
    expect(parentOf(canvas.getSnapshot(), 'fetch')).toBe('stage');
    expect(canvas.changeParent('fetch', 'stage')).toBe('unchanged');
    expect(canvas.changeParent('fetch')).toBe('committed');
    expect(parentOf(canvas.getSnapshot(), 'fetch')).toBeUndefined();
  });

  it('proposes a controlled canvas API change and applies it only when the host accepts it', async () => {
    const proposals: WorkflowCanvasGraph[] = [];
    const { host, canvas } = await mount(create, grouped, { controlled: { nodes: true }, onChange: next => { proposals.push(next); } });
    expect(canvas.changeParent('fetch', 'stage')).toBe('proposed');
    expect(proposals).toHaveLength(1);
    expect(parentOf(proposals[0]!, 'fetch')).toBe('stage');
    expect(parentOf(canvas.getSnapshot(), 'fetch')).toBeUndefined();
    await host.update(grouped);
    expect(parentOf(canvas.getSnapshot(), 'fetch')).toBeUndefined();
    await host.update(proposals[0]!);
    expect(parentOf(canvas.getSnapshot(), 'fetch')).toBe('stage');
  });

  it('exposes no canvas after dispose', async () => {
    const { host, canvas } = await mount(create, base);
    expect(host.canvas).toBe(canvas);
    await host.dispose();
    expect(host.canvas).toBeUndefined();
  });
});

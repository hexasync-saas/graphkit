// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvasRendererContext } from '../canvas.js';
const hosts: HTMLElement[] = [];
afterEach(() => { for (const host of hosts.splice(0)) host.remove(); });
function setup(options: Parameters<typeof createWorkflowCanvas>[2] = {}) {
  const host = document.createElement('div'); document.body.append(host); hosts.push(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 300, y: 0 } }], edges: [
    { id: 'e1', source: 'a', target: 'b', label: 'First' }, { id: 'e2', source: 'a', target: 'b' }, { id: 'locked', source: 'a', target: 'b', selectable: false },
  ] }, options);
  const hit = (id: string) => host.querySelector<SVGPathElement>(`[data-edge-hit="${id}"]`)!;
  return { host, canvas, hit };
}
describe('edge selection', () => {
  it('supports exclusive and additive selection alongside nodes and sends edge events', () => {
    const { host, canvas, hit } = setup(); const events: string[][] = [];
    canvas.on('selectionChangeEdges', edges => events.push(edges.map(edge => edge.id)));
    host.querySelector<HTMLElement>('[data-node-id="a"]')!.click();
    hit('e1').dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }));
    expect(canvas.getSelectedNodes().map(node => node.id)).toEqual(['a']); expect(canvas.getSelectedEdges().map(edge => edge.id)).toEqual(['e1']);
    expect(hit('e1').getAttribute('aria-pressed')).toBe('true'); expect(host.querySelector('[data-edge-id="e1"]')?.getAttribute('stroke')).toBe('var(--graphkit-edge-active, var(--graphkit-accent, var(--bh-diagram-selection-ring)))');
    hit('e2').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(canvas.getSelectedNodes()).toEqual([]); expect(canvas.getSelectedEdges().map(edge => edge.id)).toEqual(['e2']);
    expect(events).toEqual([['e1'], ['e2']]); canvas.destroy();
  });
  it('selects and toggles with keyboard and refuses nonselectable edges', () => {
    const { canvas, hit } = setup();
    expect(hit('e1').getAttribute('role')).toBe('button'); expect(hit('e1').getAttribute('aria-label')).toContain('First');
    hit('e1').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(canvas.getSelectedEdges().map(edge => edge.id)).toEqual(['e1']);
    hit('e1').dispatchEvent(new KeyboardEvent('keydown', { key: ' ', ctrlKey: true, bubbles: true }));
    expect(canvas.getSelectedEdges()).toEqual([]);
    hit('locked').dispatchEvent(new MouseEvent('click', { bubbles: true })); expect(canvas.getSelectedEdges()).toEqual([]); canvas.destroy();
  });
  it('keeps controlled selection unchanged until host sync and emits only accepted events', () => {
    const { canvas, hit } = setup({ controlled: { edges: true } }); const events: string[][] = [];
    canvas.on('selectionChangeEdges', edges => events.push(edges.map(edge => edge.id)));
    const proposals: string[] = []; canvas.graphState.subscribeProposals(p => proposals.push(p.collection));
    hit('e1').dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(canvas.getSelectedEdges()).toEqual([]); expect(events).toEqual([]); expect(proposals).toContain('edges');
    const graph = canvas.getSnapshot(); canvas.setGraph({ ...graph, edges: graph.edges.map(edge => ({ ...edge, selected: edge.id === 'e1' })) });
    expect(canvas.getSelectedEdges().map(edge => edge.id)).toEqual(['e1']); expect(events).toEqual([['e1']]); canvas.destroy();
  });
});

it('updates custom edge renderers and allows selecting their non-interactive surface', async () => {
  const { createWorkflowRendererRegistry } = await import('../renderer-registry.js');
  const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(() => {}); const selections: boolean[] = [];
  registry.register('edge', 'custom', (container, context) => {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path'); path.dataset.customSurface = ''; container.append(path);
    selections.push(!!(context.state as { selected?: boolean }).selected);
    return { update(next) { selections.push(!!(next.state as { selected?: boolean }).selected); }, dispose() {} };
  });
  const host = document.createElement('div'); document.body.append(host); hosts.push(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 300, y: 0 } }], edges: [{ id: 'e', source: 'a', target: 'b', type: 'custom' }] }, { renderers: registry });
  host.querySelector('[data-custom-surface]')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  expect(canvas.getSelectedEdges().map(edge => edge.id)).toEqual(['e']); expect(selections.at(-1)).toBe(true); canvas.destroy();
});

it('shows keyboard focus using the focus token and clears selection on the pane', () => {
  const { host, canvas, hit } = setup(); const path = host.querySelector('[data-edge-id="e1"]')!;
  const semanticStroke = path.getAttribute('stroke');
  expect(semanticStroke).toBe('var(--graphkit-contrast-edge, var(--graphkit-edge, var(--graphkit-accent, var(--bh-color-border-info))))');
  hit('e1').focus(); expect(host.querySelector('[data-edge-focus="e1"]')?.getAttribute('stroke')).toBe('var(--bh-color-border-focus)'); expect(path.getAttribute('stroke')).toBe(semanticStroke);
  hit('e1').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  host.querySelector<HTMLElement>('.graphkit-canvas')!.click(); expect(canvas.getSelectedEdges()).toEqual([]); canvas.destroy();
});

it('isolates nested edge selection payload from graph and subsequent listeners', () => {
  const host = document.createElement('div'); document.body.append(host); hosts.push(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 300, y: 0 } }], edges: [{ id: 'e', source: 'a', target: 'b', data: { nested: { count: 1 } }, controlPoints: [{ x: 150, y: 20 }] }] });
  const received: number[] = [];
  canvas.on('selectionChangeEdges', edges => { ((edges[0]!.data as { nested: { count: number } }).nested).count = 9; (edges[0]!.controlPoints![0] as { x: number }).x = 99; });
  canvas.on('selectionChangeEdges', edges => { received.push((edges[0]!.data as { nested: { count: number } }).nested.count, edges[0]!.controlPoints![0]!.x); });
  host.querySelector<SVGPathElement>('[data-edge-hit="e"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  expect(received).toEqual([1, 150]); const edge = canvas.getSelectedEdges()[0]!;
  expect((edge.data as { nested: { count: number } }).nested.count).toBe(1); expect(edge.controlPoints![0]!.x).toBe(150); canvas.destroy();
});

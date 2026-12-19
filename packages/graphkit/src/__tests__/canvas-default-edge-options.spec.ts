// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

afterEach(() => { vi.restoreAllMocks(); document.body.replaceChildren(); });
const graph = () => ({ nodes: [
  { id: 'a', label: 'A', position: { x: 0, y: 0 }, handles: [{ id: 'out', kind: 'source' as const, side: 'right' as const }] },
  { id: 'b', label: 'B', position: { x: 300, y: 0 }, handles: [{ id: 'in', kind: 'target' as const, side: 'left' as const }] },
], edges: [
  { id: 'one', source: 'a', target: 'b' },
  { id: 'two', source: 'a', target: 'b', type: 'straight', label: 'Override', selectable: true, possible: false },
] });
function mount(options: Parameters<typeof createWorkflowCanvas>[2] = {}) {
  const host = document.createElement('div'); document.body.append(host); const canvas = createWorkflowCanvas(host, graph(), { jumps: false, ...options });
  return { host, canvas };
}
it('uses edge defaults for presentation and selection without rewriting stored host edges', () => {
  const { host, canvas } = mount({ defaultEdgeOptions: { type: 'step', label: 'Default', selectable: false, possible: true } });
  expect(canvas.getSnapshot().edges[0]).not.toHaveProperty('label'); expect(canvas.getSnapshot().edges[0]).not.toHaveProperty('type');
  expect(host.querySelector('[data-edge-label="one"]')?.textContent).toBe('Default');
  expect(host.querySelector('[data-edge-label="two"]')?.textContent).toBe('Override');
  expect(host.querySelector('[data-edge-id="one"]')?.getAttribute('marker-start')).toBeTruthy();
  expect(host.querySelector('[data-edge-hit="one"]')?.getAttribute('aria-disabled')).toBe('true');
  (host.querySelector('[data-edge-hit="one"]') as SVGElement).dispatchEvent(new MouseEvent('click', { bubbles: true }));
  expect(canvas.getSelectedEdges()).toEqual([]);
  (host.querySelector('[data-edge-hit="two"]') as SVGElement).dispatchEvent(new MouseEvent('click', { bubbles: true }));
  expect(canvas.getSelectedEdges().map(edge => edge.id)).toEqual(['two']);
  expect(host.querySelector('[data-edge-id="two"]')?.getAttribute('marker-start')).toBeNull(); canvas.destroy();
});
it('stamps defaults on new connection proposals while leaving a controlled graph unchanged', () => {
  const proposals: unknown[] = []; const { host, canvas } = mount({ controlled: { edges: true }, defaultEdgeOptions: { type: 'step', label: 'Created' }, onChange: snapshot => { proposals.push(snapshot); } });
  (host.querySelector('[data-node-id="a"] [data-handle-kind="source"]') as HTMLElement).click();
  (host.querySelector('[data-node-id="b"] [data-handle-kind="target"]') as HTMLElement).click();
  expect(proposals.at(-1)).toMatchObject({ edges: expect.arrayContaining([expect.objectContaining({ source: 'a', target: 'b', type: 'step', label: 'Created' })]) });
  expect(canvas.getSnapshot().edges).toHaveLength(2); canvas.destroy();
});
it('uses optional default marker color without overriding selected or failure colors', () => {
  const { host, canvas } = mount({ defaultMarkerColor: 'rebeccapurple' });
  const marker = (id: string) => { const path = host.querySelector(`[data-edge-id="${id}"]`)!; const markerId = path.getAttribute('marker-end')!.slice(5, -1); return host.querySelector<SVGPathElement>(`marker[id="${markerId}"] path`)!; };
  expect(marker('one').getAttribute('fill')).toBe('rebeccapurple');
  canvas.graphState.updateEdge('one', { selected: true }); expect(marker('one').getAttribute('fill')).toBe('var(--graphkit-edge-active, var(--graphkit-accent, var(--bh-diagram-selection-ring)))');
  canvas.graphState.updateEdge('one', { selected: false, variant: 'failure' }); expect(marker('one').getAttribute('fill')).toBe('var(--graphkit-edge-failure, var(--bh-diagram-fail-stroke))');
  canvas.graphState.updateEdge('one', { variant: 'default', data: { execution: 'failed' } }); expect(marker('one').getAttribute('fill')).toBe('var(--graphkit-edge-execution-failed, var(--bh-diagram-fail-stroke))');
  canvas.destroy();
});
it('updates defaults at runtime without changing stored edges and preserves explicit overrides', () => {
  const { host, canvas } = mount({ defaultEdgeOptions: { label: 'Before' } });
  canvas.setDefaultEdgeOptions({ label: 'After', possible: true, selectable: false });
  expect(host.querySelector('[data-edge-label="one"]')?.textContent).toBe('After');
  expect(host.querySelector('[data-edge-label="two"]')?.textContent).toBe('Override');
  expect(canvas.getSnapshot().edges[0]).not.toHaveProperty('label');
  canvas.setDefaultEdgeOptions(); expect(host.querySelector('[data-edge-label="one"]')).toBeNull(); canvas.destroy();
});
it('renders explicit marker descriptors and validates updates atomically', () => {
  const { host, canvas } = mount({ defaultEdgeOptions: { markerEnd: { type: 'arrow', color: 'purple', width: 12, height: 14, strokeWidth: 2 } } });
  const path = host.querySelector('[data-edge-id="one"]')!; const id = path.getAttribute('marker-end')!.slice(5, -1); const marker = host.querySelector(`marker[id="${id}"]`)!;
  expect(marker.getAttribute('markerWidth')).toBe('12'); expect(marker.getAttribute('markerHeight')).toBe('14');
  expect(marker.querySelector('path')?.getAttribute('stroke')).toBe('purple'); expect(marker.querySelector('path')?.getAttribute('fill')).toBe('none');
  canvas.graphState.updateEdge('one', { markerEnd: { type: 'arrowclosed', color: 'red' } }); expect(marker.querySelector('path')?.getAttribute('fill')).toBe('red');
  canvas.graphState.updateEdge('one', { markerEnd: null }); expect(path.getAttribute('marker-end')).toBeNull();
  expect(() => canvas.setDefaultEdgeOptions({ markerEnd: { type: 'arrow', width: -1 } })).toThrow(TypeError);
  expect(host.querySelector('[data-edge-id="two"]')?.getAttribute('marker-end')).toBeTruthy(); canvas.destroy();
});
it('uses normalized source defaults for explicit start and end markers without changing workflow defaults', () => {
  const { host, canvas } = mount();
  const marker = (id: string, end: 'start' | 'end') => {
    const path = host.querySelector(`[data-edge-id="${id}"]`)!;
    return host.querySelector(`marker[id="${path.getAttribute(`marker-${end}`)!.slice(5, -1)}"]`)!;
  };
  expect(marker('one', 'end').getAttribute('orient')).toBe('auto');
  canvas.graphState.updateEdge('one', { markerStart: { type: 'arrowclosed' }, markerEnd: { type: 'arrow' } });
  for (const end of ['start', 'end'] as const) {
    expect(marker('one', end).getAttribute('orient')).toBe('auto-start-reverse');
    expect(marker('one', end).getAttribute('markerWidth')).toBe('12.5');
    expect(marker('one', end).getAttribute('markerHeight')).toBe('12.5');
  }
  canvas.graphState.updateEdge('one', { markerEnd: { type: 'arrowclosed', width: 0, height: 0, strokeWidth: 0, color: '' } });
  expect(marker('one', 'end').getAttribute('markerWidth')).toBe('0');
  expect(marker('one', 'end').getAttribute('markerHeight')).toBe('0');
  expect(marker('one', 'end').querySelector('path')?.getAttribute('stroke-width')).toBe('0');
  expect(marker('one', 'end').querySelector('path')?.getAttribute('fill')).toBe(host.querySelector('[data-edge-id="one"]')?.getAttribute('stroke'));
  expect(() => canvas.graphState.updateEdge('one', { markerEnd: { type: 'arrowclosed', width: -1 } })).toThrow(TypeError);
  canvas.graphState.updateEdge('one', { markerEnd: { type: 'arrowclosed', width: 8, height: 9, strokeWidth: 2, orient: '90deg', color: 'red' } });
  expect(marker('one', 'end').getAttribute('orient')).toBe('90deg');
  expect(marker('one', 'end').getAttribute('markerWidth')).toBe('8');
  expect(marker('one', 'end').querySelector('path')?.getAttribute('stroke-width')).toBe('2');
  expect(marker('one', 'end').querySelector('path')?.getAttribute('fill')).toBe('red');
  canvas.destroy();
});
it('applies default deletion to direct, bulk and node cascade removals, respecting per-edge override', async () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: graph().nodes, edges: [
    { id: 'locked', source: 'a', target: 'b' }, { id: 'allowed', source: 'a', target: 'b', deletable: true },
  ] }, { defaultEdgeOptions: { deletable: false } });
  canvas.graphState.removeEdge('locked'); canvas.graphState.removeEdges(['locked']); expect(canvas.getSnapshot().edges).toHaveLength(2);
  const result = await canvas.graphState.deleteElements({ edges: ['locked', 'allowed'] });
  expect(result.edges.map(edge => edge.id)).toEqual(['allowed']); expect(canvas.getSnapshot().edges.map(edge => edge.id)).toEqual(['locked']);
  canvas.graphState.removeNodes(['a']); expect(canvas.getSnapshot().edges.map(edge => edge.id)).toEqual(['locked']);
  canvas.setDefaultEdgeOptions({ deletable: true }); canvas.graphState.removeEdge('locked'); expect(canvas.getSnapshot().edges).toHaveLength(0); canvas.destroy();
});
it('rechecks default deletion after an asynchronous host decision and preserves controlled proposals', async () => {
  let resolve!: (value: boolean) => void; const changes: unknown[] = [];
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: graph().nodes, edges: [{ id: 'edge', source: 'a', target: 'b' }] }, { controlled: { edges: true }, onChange: snapshot => { changes.push(snapshot); }, onBeforeDelete: () => new Promise<boolean>(r => { resolve = r; }) });
  const pending = canvas.graphState.deleteElements({ edges: ['edge'] }); canvas.setDefaultEdgeOptions({ deletable: false }); resolve(true);
  expect((await pending).status).toBe('cancelled'); expect(changes).toHaveLength(0);
  canvas.setDefaultEdgeOptions({ deletable: true }); canvas.graphState.removeEdge('edge'); expect(changes).toHaveLength(1); expect(canvas.getSnapshot().edges).toHaveLength(1); canvas.destroy();
});
it('applies runtime hidden defaults only to edges without explicit overrides', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: graph().nodes, edges: [{ id: 'one', source: 'a', target: 'b' }, { id: 'two', source: 'a', target: 'b', hidden: false }] }, { defaultEdgeOptions: { hidden: true } });
  expect(host.querySelector('[data-edge-id="one"]')).toBeNull(); expect(host.querySelector('[data-edge-id="two"]')).not.toBeNull();
  canvas.setDefaultEdgeOptions({ hidden: false }); expect(host.querySelector('[data-edge-id="one"]')).not.toBeNull(); expect(canvas.getSnapshot().edges[0]).not.toHaveProperty('hidden'); canvas.destroy();
});
it('does not allow replacement deletion payloads to bypass the current default', async () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: graph().nodes, edges: [{ id: 'edge', source: 'a', target: 'b' }] }, {
    defaultEdgeOptions: { deletable: false }, onBeforeDelete: () => ({ nodes: [], edges: [{ id: 'edge', source: 'a', target: 'b', deletable: true }] }),
  });
  expect((await canvas.graphState.deleteElements({ edges: ['edge'] })).status).toBe('cancelled'); expect(canvas.getSnapshot().edges).toHaveLength(1); canvas.destroy();
});
it('uses default data for presentation and gives per-edge data precedence without changing graph', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: graph().nodes, edges: [
    { id: 'one', source: 'a', target: 'b' }, { id: 'two', source: 'a', target: 'b', data: { label: 'own' } },
  ] }, { defaultEdgeOptions: { data: { label: 'fallback' } } });
  expect(host.querySelector('[data-edge-label="one"]')?.textContent).toBe('fallback'); expect(host.querySelector('[data-edge-label="two"]')?.textContent).toBe('own');
  expect(canvas.getSnapshot().edges[0]).not.toHaveProperty('data'); canvas.setDefaultEdgeOptions({ data: { label: 'changed' } });
  expect(host.querySelector('[data-edge-label="one"]')?.textContent).toBe('changed'); expect(host.querySelector('[data-edge-label="two"]')?.textContent).toBe('own'); canvas.destroy();
});
it('updates default marker color at runtime and returns to theme tokens on reset', () => {
  const { host, canvas } = mount(); const path = host.querySelector('[data-edge-id="one"]')!; const id = path.getAttribute('marker-end')!.slice(5, -1); const shape = host.querySelector(`marker[id="${id}"] path`)!;
  canvas.setDefaultMarkerColor('orange'); expect(shape.getAttribute('fill')).toBe('orange');
  expect(() => canvas.setDefaultMarkerColor('')).toThrow(TypeError); expect(shape.getAttribute('fill')).toBe('orange');
  canvas.setDefaultMarkerColor(); expect(shape.getAttribute('fill')).toBe('var(--graphkit-contrast-edge, var(--graphkit-edge, var(--graphkit-accent, var(--bh-color-border-info))))'); canvas.destroy();
});
it('applies edge CSS defaults and overrides while preserving semantic focus, selection and failure', () => {
  const { host, canvas } = mount({ defaultEdgeOptions: { style: { stroke: 'red', strokeWidth: 5, opacity: 0.7 } } });
  const path = host.querySelector<SVGPathElement>('[data-edge-id="one"]')!;
  expect(path.style.stroke).toBe('red'); expect(path.style.strokeWidth).toBe('5'); expect(path.style.opacity).toBe('0.7');
  canvas.graphState.updateEdge('one', { selected: true }); expect(path.style.stroke).toBe('var(--graphkit-edge-active, var(--graphkit-accent, var(--bh-diagram-selection-ring)))');
  canvas.graphState.updateEdge('one', { selected: false, variant: 'failure' }); expect(path.style.stroke).toBe('var(--graphkit-edge-failure, var(--bh-diagram-fail-stroke))');
  canvas.graphState.updateEdge('one', { variant: 'default', style: { stroke: 'blue', strokeWidth: 3 } }); expect(path.style.stroke).toBe('blue'); expect(path.style.strokeWidth).toBe('3'); expect(path.style.opacity).toBe('');
  canvas.setDefaultEdgeOptions({ style: { stroke: 'green' } }); expect(path.style.stroke).toBe('blue');
  canvas.graphState.updateEdge('one', { style: undefined }); expect(path.getAttribute('stroke')).toBe('var(--graphkit-contrast-edge, var(--graphkit-edge, var(--graphkit-accent, var(--bh-color-border-info))))'); expect(path.style.stroke).toBe(''); canvas.destroy();
});
it('exposes an accessible animation pause control only when needed and preserves edge overrides', () => {
  const { host, canvas } = mount({ defaultEdgeOptions: { animated: true } });
  const pause = host.querySelector<HTMLButtonElement>('[data-workflow-animation-pause]')!; const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
  expect(pause.hidden).toBe(false); expect(pause.getAttribute('aria-pressed')).toBe('false');
  expect(host.querySelector('[data-edge-id="one"]')?.getAttribute('data-workflow-animated')).toBe('true');
  expect(host.querySelector('[data-edge-hit="one"]')?.hasAttribute('data-workflow-animated')).toBe(false);
  pause.click(); expect(root.dataset.edgeAnimationPaused).toBe('true'); expect(pause.getAttribute('aria-pressed')).toBe('true');
  canvas.setEdgeAnimationPaused(false); expect(root.dataset.edgeAnimationPaused).toBe('false');
  canvas.setDefaultEdgeOptions({ animated: false }); expect(pause.hidden).toBe(true); canvas.destroy();
});
it('keeps styled edge focus and trace visible and returns to the host style afterwards', () => {
  // Give nodes and handles a layout so the edge resolves and renders: a hidden (display: none) hit path cannot take focus.
  const rect = (x: number, width: number, height: number) => ({ x, y: 0, left: x, right: x + width, top: 0, bottom: height, width, height, toJSON() {} });
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const node = this.closest<HTMLElement>('[data-node-id]'); const x = node?.dataset.nodeId === 'b' ? 300 : 0;
    if (this.dataset.handleKind) return rect(x + (this.dataset.handleKind === 'source' ? 100 : 0), 10, 10);
    return node ? rect(x, 100, 40) : rect(0, 800, 600);
  });
  const { host, canvas } = mount({ defaultEdgeOptions: { style: { stroke: 'red' } } }); const path = host.querySelector<SVGPathElement>('[data-edge-id="one"]')!;
  const hit = host.querySelector<SVGElement>('[data-edge-hit="one"]')!; hit.focus(); expect(host.querySelector('[data-edge-focus="one"]')).not.toBeNull(); expect(path.style.stroke).toBe('red');
  hit.blur(); canvas.trace('a', { direction: 'out', depth: 1 }); expect(path.style.stroke).toBe('var(--graphkit-edge-active, var(--graphkit-accent, var(--bh-diagram-selection-ring)))');
  canvas.clearTrace(); expect(path.style.stroke).toBe('red'); canvas.destroy();
});
it('rejects malformed style before changing the effective defaults', () => {
  const { host, canvas } = mount({ defaultEdgeOptions: { style: { stroke: 'red' } } });
  expect(() => canvas.setDefaultEdgeOptions({ style: { strokeWidth: NaN } })).toThrow(TypeError);
  expect(host.querySelector<SVGPathElement>('[data-edge-id="one"]')!.style.stroke).toBe('red'); canvas.destroy();
});
it('derives selected presentation from defaults while selection queries retain authoritative edge state', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: graph().nodes, edges: [
    { id: 'one', source: 'a', target: 'b' }, { id: 'two', source: 'a', target: 'b', selected: false },
  ] }, { controlled: { edges: true }, defaultEdgeOptions: { selected: true, style: { opacity: 0 } } });
  expect(host.querySelector('[data-edge-hit="one"]')?.getAttribute('aria-pressed')).toBe('true');
  expect(host.querySelector('[data-edge-hit="two"]')?.getAttribute('aria-pressed')).toBe('false');
  const first = host.querySelector<SVGPathElement>('[data-edge-id="one"]')!;
  expect(first.style.stroke).toBe('var(--graphkit-edge-active, var(--graphkit-accent, var(--bh-diagram-selection-ring)))'); expect(first.style.opacity).toBe('1');
  expect(canvas.getSelectedEdges()).toEqual([]); expect(canvas.getSnapshot().edges[0]).not.toHaveProperty('selected');
  canvas.setDefaultEdgeOptions({ selected: false }); expect(host.querySelector('[data-edge-hit="one"]')?.getAttribute('aria-pressed')).toBe('false');
  expect(canvas.getSelectedEdges()).toEqual([]); canvas.destroy();
});
it('stamps selected defaults only onto new controlled connection proposals', () => {
  const proposals: unknown[] = []; const { host, canvas } = mount({ controlled: { edges: true }, defaultEdgeOptions: { selected: true }, onChange: snapshot => { proposals.push(snapshot); } });
  (host.querySelector('[data-node-id="a"] [data-handle-kind="source"]') as HTMLElement).click();
  (host.querySelector('[data-node-id="b"] [data-handle-kind="target"]') as HTMLElement).click();
  expect(proposals.at(-1)).toMatchObject({ edges: expect.arrayContaining([expect.objectContaining({ selected: true })]) });
  expect(canvas.getSelectedEdges()).toEqual([]); canvas.destroy();
});
it('rejects unsafe and malformed CSS values without changing the host graph', () => {
  const { canvas } = mount(); const before = canvas.getSnapshot();
  expect(() => canvas.graphState.updateEdge('one', { style: { '--bad': '"/><script>bad()</script>' } })).toThrow(TypeError);
  expect(() => canvas.setDefaultEdgeOptions({ style: { '--bad': '"unclosed' } })).toThrow(TypeError);
  expect(canvas.getSnapshot()).toEqual(before); canvas.destroy();
});
it('updates pause control labels at runtime and pauses when controls are hidden', () => {
  const { host, canvas } = mount({ defaultEdgeOptions: { animated: true }, texts: { edgeAnimation: { pause: 'Dừng chuyển động', resume: 'Tiếp tục' } } });
  const pause = host.querySelector<HTMLButtonElement>('[data-workflow-animation-pause]')!; const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
  expect(pause.textContent).toBe('Dừng chuyển động'); pause.click(); expect(pause.textContent).toBe('Tiếp tục');
  canvas.setEdgeAnimationPaused(false); canvas.setComposition({ controls: { visible: false } }); expect(root.dataset.edgeAnimationPaused).toBe('true');
  canvas.setComposition({ controls: { visible: true } }); expect(root.dataset.edgeAnimationPaused).toBe('false');
  canvas.setTexts({ edgeAnimation: { pause: 'Pause', resume: 'Resume' } }); expect(pause.textContent).toBe('Pause'); canvas.destroy();
});

it('uses the source hit width and honors runtime defaults and explicit zero', () => {
  const { host, canvas } = mount();
  const hit = (id: string) => host.querySelector<SVGPathElement>(`[data-edge-hit="${id}"]`)!;
  try {
    expect(hit('one').getAttribute('stroke-width')).toBe('20');
    canvas.setDefaultEdgeOptions({ interactionWidth: 30 });
    expect(hit('one').getAttribute('stroke-width')).toBe('30');
    canvas.graphState.updateEdge('one', { interactionWidth: 0 });
    expect(hit('one').getAttribute('stroke-width')).toBe('0');
    expect(hit('one').style.pointerEvents).toBe('none');
    expect(hit('two').getAttribute('stroke-width')).toBe('30');
    canvas.setDefaultEdgeOptions();
    expect(hit('two').getAttribute('stroke-width')).toBe('20');
    expect(hit('one').style.pointerEvents).toBe('none');
  } finally { canvas.destroy(); }
});

it('retains animated semantic dashes and host overrides across selection changes', () => {
  const { host, canvas } = mount({ defaultEdgeOptions: { animated: true, tone: 'red' } });
  const path = host.querySelector<SVGPathElement>('[data-edge-id="one"]')!;
  expect(path.getAttribute('stroke-dasharray')).toBe('var(--graphkit-edge-tone-red-dash, 2 4)');
  expect(path.style.strokeDasharray).toBe('');
  canvas.graphState.updateEdge('one', { selected: true });
  expect(path.style.strokeDasharray).toBe('var(--graphkit-edge-tone-red-dash, 2 4)');
  canvas.graphState.updateEdge('one', { selected: false, tone: 'green' });
  expect(path.getAttribute('stroke-dasharray')).toBe('var(--graphkit-edge-tone-green-dash, 9 3 2 3)');
  expect(path.style.strokeDasharray).toBe('');
  canvas.graphState.updateEdge('one', { style: { strokeDasharray: '3 7' } });
  expect(path.style.strokeDasharray).toBe('3 7');
  canvas.graphState.updateEdge('one', { style: undefined, animated: false });
  expect(path.style.strokeDasharray).toBe('');
  expect(path.getAttribute('stroke-dasharray')).toBe('var(--graphkit-edge-tone-green-dash, 9 3 2 3)');
  canvas.destroy();
});

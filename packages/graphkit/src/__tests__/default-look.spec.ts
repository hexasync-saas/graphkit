// @vitest-environment jsdom
// The default look (beehexa.design) with no styling hook from the host, and each host hook still winning over it.
import { afterEach, expect, it } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvasGraph, type WorkflowCanvasOptions } from '../canvas.js';

const hosts: HTMLElement[] = [];
afterEach(() => { for (const host of hosts.splice(0)) host.remove(); });
const mount = (graph: WorkflowCanvasGraph, options?: WorkflowCanvasOptions) => {
  const host = document.createElement('div'); document.body.append(host); hosts.push(host);
  return { host, canvas: createWorkflowCanvas(host, graph, options) };
};
const node = (id: string, extra: Record<string, unknown> = {}) => ({ id, label: id.toUpperCase(), position: { x: 0, y: 0 }, ...extra });

it('draws a card without an icon with the built-in icon in an info-toned tile; an empty icon draws no tile', () => {
  const { host, canvas } = mount({ nodes: [node('a', { cardLook: { kindLabel: 'Step' } }), node('b', { cardLook: { kindLabel: 'Step', icon: '' } })], edges: [] });
  try {
    const rows = (id: string) => host.querySelector<HTMLElement>(`[data-node-id="${id}"] [data-card-rows]`)!;
    const icon = rows('a').querySelector<HTMLElement>('[data-card-field="icon"][data-card-default-icon][aria-hidden="true"]')!;
    expect(icon.querySelector('svg[data-graphkit-icon="node"][aria-hidden="true"]')).not.toBeNull();
    expect(icon.style.background).toBe('var(--graphkit-card-tile-bg, var(--graphkit-internal-accent-tile, var(--bh-color-background-info-subtle)))');
    expect(icon.style.color).toBe('var(--graphkit-contrast-tone, var(--graphkit-card-tile-fg, var(--graphkit-accent, var(--bh-color-icon-info))))');
    expect(rows('a').querySelector('[data-card-field="kind"]')?.textContent).toBe('Step');
    expect(rows('b').querySelector('[data-card-field="icon"]')).toBeNull();
  } finally { canvas.destroy(); }
});

it('lets a host glyph, tone and icon renderer replace the default tile', () => {
  const { host, canvas } = mount({ nodes: [node('glyph', { cardLook: { icon: '▣', tone: 'green' } }), node('drawn', { cardLook: { tone: 'brand' } })], edges: [] }, {
    cardTones: { brand: { background: 'var(--host-bg)', color: 'var(--host-fg)' } },
    cardIconRenderer: (container, context) => { if (context.node.id !== 'drawn') return null; container.textContent = 'host'; return { update() {}, dispose() {} }; },
  });
  try {
    const glyph = host.querySelector<HTMLElement>('[data-node-id="glyph"] [data-card-rows] [data-card-field="icon"]')!;
    expect(glyph.textContent).toBe('▣'); expect(glyph.hasAttribute('data-card-default-icon')).toBe(false);
    expect(glyph.style.background).toBe('var(--graphkit-tone-green-bg, var(--bh-color-green-3))');
    const drawn = host.querySelector<HTMLElement>('[data-node-id="drawn"] [data-card-rows] [data-card-icon="main"]')!;
    expect(drawn.textContent).toBe('host'); expect(drawn.style.background).toBe('var(--host-bg)');
    expect(host.querySelector('[data-node-id="drawn"] [data-card-default-icon]')).toBeNull();
  } finally { canvas.destroy(); }
});

it('raises plain and card nodes as card surfaces, but not groups, outlines or annotations', () => {
  const { host, canvas } = mount({ nodes: [node('plain'), node('card', { cardLook: {} }), node('diamond', { shape: 'diamond' }), node('group', { position: { x: 400, y: 0 }, width: 300, height: 200, group: { expanded: true } }), node('child', { parentId: 'group', position: { x: 20, y: 60 } })], edges: [] });
  try {
    const surface = (id: string) => host.querySelector<HTMLElement>(`[data-node-id="${id}"]`)!.dataset.workflowSurface;
    expect([surface('plain'), surface('card'), surface('child'), surface('diamond'), surface('group')]).toEqual(['card', 'card', 'card', undefined, undefined]);
    const plain = host.querySelector<HTMLElement>('[data-node-id="plain"]')!;
    expect(plain.style.border).toContain('var(--graphkit-node-stroke, var(--graphkit-contrast-node-border, var(--bh-color-border)))');
    expect(plain.style.borderRadius).toBe('var(--bh-radius-card)');
    const style = [...host.querySelectorAll('style')].map(element => element.textContent).join('\n');
    expect(style).toContain(':where(.graphkit-canvas [data-workflow-scene] > [data-node-id][data-workflow-surface="card"]) { box-shadow: var(--graphkit-node-shadow, var(--bh-elevation-shadow-raised)); }');
  } finally { canvas.destroy(); }
});

it('draws the group toggle as a chevron that follows the expanded state', () => {
  const { host, canvas } = mount({ nodes: [node('group', { width: 300, height: 200, group: { expanded: true } }), node('child', { parentId: 'group', position: { x: 20, y: 60 } })], edges: [] });
  try {
    const toggle = host.querySelector<HTMLButtonElement>('[data-group-toggle="group"]')!;
    expect(toggle.querySelector('svg[data-graphkit-icon="groupCollapse"][aria-hidden="true"]')).not.toBeNull();
    expect(toggle.getAttribute('aria-label')).toBe('Collapse GROUP'); expect(toggle.title).toBe('Collapse GROUP');
    canvas.graphState.updateNode('group', { group: { expanded: false } });
    expect(toggle.querySelector('svg[data-graphkit-icon="groupExpand"]')).not.toBeNull(); expect(toggle.children).toHaveLength(1);
  } finally { canvas.destroy(); }
});

it('draws a resting edge and its arrowhead in the brand blue, and a host edge colour still wins', () => {
  const graph = { nodes: [node('a'), node('b', { position: { x: 300, y: 0 } })], edges: [{ id: 'e', source: 'a', target: 'b' }] };
  const { host, canvas } = mount(graph);
  try {
    const path = host.querySelector<SVGPathElement>('path[data-edge-id="e"]')!;
    const ink = 'var(--graphkit-contrast-edge, var(--graphkit-edge, var(--graphkit-accent, var(--bh-color-border-info))))';
    expect(path.getAttribute('stroke')).toBe(ink);
    const marker = host.querySelector(`marker[id="${path.getAttribute('marker-end')!.slice(5, -1)}"] path`)!;
    expect(marker.getAttribute('fill')).toBe(ink);
    canvas.graphState.updateEdge('e', { style: { stroke: 'var(--host-edge)' } }); expect(path.getAttribute('stroke')).toBe('var(--host-edge)');
  } finally { canvas.destroy(); }
});

it('draws an edge label background as a pill unless the host gives a radius', () => {
  const original = Object.getOwnPropertyDescriptor(SVGElement.prototype, 'getBBox');
  Object.defineProperty(SVGElement.prototype, 'getBBox', { configurable: true, value: () => ({ x: 0, y: 0, width: 40, height: 16 }) });
  const graph = { nodes: [node('a'), node('b', { position: { x: 300, y: 0 } })], edges: [{ id: 'pill', source: 'a', target: 'b', label: 'yes' }, { id: 'square', source: 'b', target: 'a', label: 'no', labelBgBorderRadius: 3 }] };
  const { host, canvas } = mount(graph);
  try {
    const background = (id: string) => host.querySelector<SVGRectElement>(`[data-edge-label-background="${id}"]`)!;
    expect(['width', 'height', 'rx', 'ry'].map(name => background('pill').getAttribute(name))).toEqual(['56', '20', '10', '10']);
    expect(['rx', 'ry'].map(name => background('square').getAttribute(name))).toEqual(['3', '3']);
  } finally {
    canvas.destroy();
    if (original) Object.defineProperty(SVGElement.prototype, 'getBBox', original); else delete (SVGElement.prototype as { getBBox?: unknown }).getBBox;
  }
});

it('keeps the default look overridable: zero-specificity rules that read --graphkit-* variables before the tokens', () => {
  const { host, canvas } = mount({ nodes: [], edges: [] });
  try {
    const style = host.querySelector('.graphkit-canvas > style')!.textContent!;
    const rules = style.split('\n').map(line => line.trim()).filter(line => /graphkit-dock|data-group-toggle\]\)|data-workflow-surface|data-edge-label\]/.test(line) && !line.startsWith('@media'));
    expect(rules.length).toBeGreaterThanOrEqual(15);
    expect(rules.filter(rule => !rule.startsWith(':where('))).toEqual([]);
    expect(style).toContain('background: var(--graphkit-dock-bg, var(--graphkit-chrome-bg, var(--bh-color-surface)))');
    expect(style).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
  } finally { canvas.destroy(); }
});

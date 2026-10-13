// @vitest-environment jsdom
/// <reference lib="dom" />
import { beforeAll, describe, expect, it, vi } from 'vitest';
import {
  compile, DESIGNER_THEME_STYLE_REGIONS,
  DESIGNER_THEME_STYLE_REGION_DISPOSITIONS, PROJECTED_THEME_STYLE_REGIONS,
  type DesignerThemeStyleRegion, type WorkflowRendererScene,
  type DesignerThemeStyleRegionDisposition,
} from '@beehexa/workflow-designer-core';
import { adapters, mounted, profileFor, cssValue, slot, type Adapter } from './nodeContentRegions113.fixture.js';
import { routePath } from './interactionOutline114.fixture.js';
import { markerParts, svgValue } from './diagnosticError114.fixture.js';
import {
  createStory115RegionScene as corpus,
  story115VisualDesign as design,
  story115VisualWorkflow as workflow,
} from './story115VisualParityCorpus.fixture.js';

// Product declarations enumerate obligations, never evidence. This independent consumer map
// must repaint real mounted DOM/SVG. A write site proves nothing; only a read site does.
interface Surface { readonly host: HTMLElement; readonly node: HTMLElement }
type Paint = Readonly<Record<string, string | number>>;
type ElementReader = (surface: Surface, adapter: Adapter, scene: WorkflowRendererScene, target: 'node' | 'route') => HTMLElement | SVGElement;
interface Consumer {
  readonly initial: Readonly<Record<string, string | number>>;
  readonly changed: Readonly<Record<string, string | number>>;
  readonly read: (surface: Surface, adapter: Adapter, scene: WorkflowRendererScene, target: 'node' | 'route') => Paint;
  readonly expected: (changed: boolean) => Paint;
}
const required = <T extends Element>(host: Element, selector: string): T => {
  const element = host.querySelector<T>(selector);
  if (!element) throw new Error(`Missing actual rendered consumer ${selector}`);
  return element;
};
const root = (surface: Surface, adapter: Adapter) => required<HTMLElement>(surface.host,
  adapter === 'vanilla' ? '[data-hexasync-workflow-renderer]' : adapter === 'react' ? '.react-flow' : '.vue-flow');
const declaration = (element: HTMLElement | SVGElement, property: string): string =>
  element.style.getPropertyValue(property) || element.getAttribute(property) || '';
const paint = (element: HTMLElement | SVGElement, properties: readonly string[]): Paint =>
  Object.fromEntries(properties.map(property => [property, cssValue(property, declaration(element, property))]));
const cssConsumer = (
  initial: Consumer['initial'], changed: Consumer['changed'], properties: readonly string[],
  element: ElementReader,
  expectedInitial: Paint, expectedChanged: Paint,
): Consumer => ({ initial, changed, read: (surface, adapter, scene, target) => paint(element(surface, adapter, scene, target), properties),
  expected: changed => Object.fromEntries(Object.entries(changed ? expectedChanged : expectedInitial)
    .map(([property, value]) => [property, cssValue(property, String(value))])) });
const background = (element: ElementReader): Consumer => cssConsumer(
  { backgroundColor: '#f59e0b' }, { backgroundColor: '#123456' }, ['background-color'], element,
  { 'background-color': '#f59e0b' }, { 'background-color': '#123456' });
const foreground = (name: string): Consumer => cssConsumer(
  { color: '#123456' }, { color: '#654321' }, ['color'], surface => slot(surface.node, name),
  { color: '#123456' }, { color: '#654321' });
const ring: Consumer = cssConsumer({ borderColor: '#123456' }, { borderColor: '#654321' }, ['outline-color'],
  (surface, adapter, scene, target) => target === 'node' ? surface.node : routePath(surface.host, adapter, scene),
  { 'outline-color': '#123456' }, { 'outline-color': '#654321' });
const consumers: Partial<Record<DesignerThemeStyleRegion, Consumer>> = {
  canvas: background(root),
  canvasGrid: {
    initial: { borderWidth: 3 }, changed: { borderWidth: 5 },
    read: (surface, adapter) => {
      const image = root(surface, adapter).style.backgroundImage;
      const stops = /\s(\d+(?:\.\d+)?)px\s*,\s*transparent\s+(\d+(?:\.\d+)?)px\)/.exec(image);
      if (!stops) throw new Error(`Missing actual canvasGrid radial-gradient consumer: ${image}`);
      return { radius: Number(stops[1]), transparentRadius: Number(stops[2]) };
    }, expected: changed => ({ radius: changed ? 5 : 3, transparentRadius: changed ? 5 : 3 }),
  },
  node: background(surface => surface.node),
  nodeLeadingIcon: foreground('leading-icon'), nodeEyebrow: foreground('eyebrow'),
  nodeTitle: foreground('title'), nodeBody: foreground('body'),
  nodeTrailingIcon: foreground('trailing-icon'), nodeBadge: foreground('badges'),
  nodePort: cssConsumer(
    { opacity: 0.35, shadowColor: '#102030', shadowBlur: 5, shadowOffsetX: 2, shadowOffsetY: -3 },
    { opacity: 0.65, shadowColor: '#405060', shadowBlur: 7, shadowOffsetX: -4, shadowOffsetY: 6 },
    ['opacity', 'box-shadow'], (surface, adapter, scene) => {
    const port = scene.nodes.find(node => node.id === 'first')?.ports[0];
    if (!port) throw new Error('Compiler did not produce a real first-node port');
    const selector = adapter === 'vanilla' ? '[data-hexasync-port-id]' : '[data-handleid]';
    const element = Array.from(surface.node.querySelectorAll<HTMLElement>(selector)).find(candidate =>
      (adapter === 'vanilla' ? candidate.dataset.hexasyncPortId : candidate.getAttribute('data-handleid')) === port.id);
    if (!element) throw new Error(`Missing actual ${adapter} port ${port.id}`);
    return element;
  }, { opacity: 0.35, 'box-shadow': '2px -3px 5px #102030' },
    { opacity: 0.65, 'box-shadow': '-4px 6px 7px #405060' }),
  nodeResizeHandle: background((surface, adapter) => required<HTMLElement>(surface.node,
    adapter === 'react' ? '.react-flow__resize-control.handle' : '[data-hexasync-resize-handle]')),
  connection: cssConsumer({ strokeLineCap: 'round' }, { strokeLineCap: 'square' }, ['stroke-linecap'],
    (surface, adapter, scene) => routePath(surface.host, adapter, scene),
    { 'stroke-linecap': 'round' }, { 'stroke-linecap': 'square' }),
  connectionLabel: cssConsumer({ color: '#123456' }, { color: '#654321' }, ['fill'], (surface, adapter, scene) => {
    const path = routePath(surface.host, adapter, scene);
    if (adapter !== 'vanilla') return required<SVGTextElement>(path.closest('g[data-id]')!, `.${adapter === 'react' ? 'react-flow' : 'vue-flow'}__edge-text`);
    const label = Array.from(surface.host.querySelectorAll<SVGTextElement>('[data-hexasync-route-label]'))
      .find(element => element.getAttribute('data-hexasync-route-label') === scene.routes[0]!.id);
    if (!label) throw new Error('Missing actual route label');
    return label;
  }, { fill: '#123456' }, { fill: '#654321' }),
  connectionMarker: {
    initial: { color: '#ef4444', strokeColor: '#10b981', strokeWidth: 5, opacity: 0.35 },
    changed: { color: '#a855f7', strokeColor: '#f59e0b', strokeWidth: 3, opacity: 0.65 },
    read: (surface, adapter, scene) => {
      const path = routePath(surface.host, adapter, scene);
      let shape: SVGElement;
      if (adapter === 'vanilla') {
        const reference = path.getAttribute('marker-end');
        const id = /^url\(#(.+)\)$/.exec(reference ?? '')?.[1];
        const marker = Array.from(surface.host.querySelectorAll<SVGElement>('defs marker')).find(element => element.id === (id === undefined ? undefined : decodeURIComponent(id)));
        if (!marker) throw new Error(`Missing actual route-referenced marker ${reference}`);
        shape = required<SVGElement>(marker, 'path, circle');
      } else shape = required<SVGElement>(path.closest('g[data-id]')!, 'g[data-connection-marker="end"] > path, g[data-connection-marker="end"] > circle');
      let opacity = 1;
      for (let element: Element | null = shape; element && element !== surface.host; element = element.parentElement) {
        opacity *= Number((element as SVGElement).style?.opacity || element.getAttribute('opacity') || 1);
      }
      return { ...paint(shape, ['fill', 'stroke']), width: Number(declaration(shape, 'stroke-width')), opacity };
    },
    expected: changed => ({ fill: cssValue('fill', changed ? '#a855f7' : '#ef4444'),
      stroke: cssValue('stroke', changed ? '#f59e0b' : '#10b981'), width: changed ? 3 : 5, opacity: changed ? 0.65 : 0.35 }),
  },
  selection: ring, focus: ring,
  diagnosticError: {
    initial: { borderColor: '#123456', backgroundColor: '#234567', color: '#345678', strokeWidth: 7 },
    changed: { borderColor: '#456789', backgroundColor: '#56789a', color: '#6789ab', strokeWidth: 3 },
    read: (surface, _adapter, scene) => {
      const { line, circle, text } = markerParts(surface.host, scene);
      return { lineStroke: cssValue('stroke', svgValue(line, 'stroke')), circleStroke: cssValue('stroke', svgValue(circle, 'stroke')),
        circleFill: cssValue('fill', svgValue(circle, 'fill')), textFill: cssValue('fill', svgValue(text, 'fill')),
        width: Number(svgValue(line, 'stroke-width')) };
    }, expected: changed => ({ lineStroke: cssValue('stroke', changed ? '#456789' : '#123456'),
      circleStroke: cssValue('stroke', changed ? '#456789' : '#123456'), circleFill: cssValue('fill', changed ? '#56789a' : '#234567'),
      textFill: cssValue('fill', changed ? '#6789ab' : '#345678'), width: changed ? 3 : 7 }),
  },
};
const obligationMessage = (region: string, adapter: Adapter) =>
  `${region}/${adapter}: declared projection or style bucket lacks actual consumed rendered paint. A write site proves nothing; only a read site does.`;
const assertCoverage = (
  rows: readonly DesignerThemeStyleRegionDisposition[] = DESIGNER_THEME_STYLE_REGION_DISPOSITIONS,
  readers: Partial<Record<DesignerThemeStyleRegion, Consumer>> = consumers,
  projected: readonly DesignerThemeStyleRegion[] = PROJECTED_THEME_STYLE_REGIONS,
): Set<DesignerThemeStyleRegion> => {
  for (const region of DESIGNER_THEME_STYLE_REGIONS) {
    const matches = rows.filter(row => row.region === region);
    if (matches.length !== 1 || !['projecting', 'non-projecting'].includes(matches[0]!.disposition)) {
      throw new Error(`${region}: missing exclusive disposition. A write site proves nothing; only a read site does.`);
    }
  }
  const regions = new Set<DesignerThemeStyleRegion>([
    ...projected, ...rows.filter(row => row.disposition === 'projecting').map(row => row.region),
  ]);
  for (const region of regions) for (const adapter of adapters) {
    if (!readers[region]) throw new Error(obligationMessage(region, adapter));
  }
  return regions;
};
const assertRepaint = async (
  adapter: Adapter, region: DesignerThemeStyleRegion, target: 'node' | 'route',
  consumer: Consumer,
): Promise<void> => {
  const message = obligationMessage(region, adapter);
  const baselineScene = await corpus(region, 'omitted', target);
  const surface = await mounted(adapter, baselineScene, 'all', { workflow, design }, { resizeNode: true });
  const observe = (view: Surface, scene: WorkflowRendererScene): Paint => {
    try { return consumer.read(view, adapter, scene, target); }
    catch (error) { throw new Error(`${message} ${String(error)}`); }
  };
  const baseline = observe(surface, baselineScene);
  const geometry = {
    path: routePath(surface.host, adapter, baselineScene).getAttribute('d'),
    nodes: baselineScene.nodes.map(node => node.bounds),
    routes: baselineScene.routes.map(route => route.points),
  };
  const initialScene = await corpus(region, 'initial', target);
  const initialSurface = await surface.update(initialScene);
  await vi.waitFor(() => expect(observe(initialSurface, initialScene), message).toEqual(consumer.expected(false)));
  const original = observe(initialSurface, initialScene);
  const changedScene = await corpus(region, 'changed', target);
  const changedSurface = await surface.update(changedScene);
  await vi.waitFor(() => expect(observe(changedSurface, changedScene), message).toEqual(consumer.expected(true)));
  expect(observe(changedSurface, changedScene), message).not.toEqual(original);
  const removedScene = await corpus(region, 'omitted', target);
  const removedSurface = await surface.update(removedScene);
  await vi.waitFor(() => expect(observe(removedSurface, removedScene), `${message} Region removal must restore its actual omitted baseline.`).toEqual(baseline));
  for (const scene of [initialScene, changedScene, removedScene]) {
    expect(scene.selection, message).toEqual(baselineScene.selection);
    expect(scene.nodes.map(node => node.bounds), message).toEqual(geometry.nodes);
    expect(scene.routes.map(route => route.points), message).toEqual(geometry.routes);
  }
  expect(routePath(removedSurface.host, adapter, removedScene).getAttribute('d'), message).toBe(geometry.path);
};
const obligations = new Set<DesignerThemeStyleRegion>([
  ...PROJECTED_THEME_STYLE_REGIONS,
  ...DESIGNER_THEME_STYLE_REGION_DISPOSITIONS.filter(row => row.disposition === 'projecting').map(row => row.region),
]);

describe('Story 1.15 every projecting region reaches real mounted adapters', () => {
  beforeAll(() => assertCoverage());
  for (const adapter of adapters) for (const region of obligations) {
    const targets = region === 'selection' || region === 'focus' ? ['node', 'route'] as const : ['node'] as const;
    for (const target of targets) it(`[P0] ${adapter}/${region}/${target} changes actual consumed paint for every authored field`, async () => {
      const consumer = consumers[region];
      if (!consumer) throw new Error(obligationMessage(region, adapter));
      await assertRepaint(adapter, region, target, consumer);
    });
  }
  it('[P0] fails by name when a published region has neither disposition', () => {
    expect(() => assertCoverage(DESIGNER_THEME_STYLE_REGION_DISPOSITIONS.filter(row => row.region !== 'controls')))
      .toThrow(/controls: missing exclusive disposition.*write site proves nothing; only a read site does/);
  });
  it('[P0] fails by name for an unconsumed projecting region', () => {
    const readers = { ...consumers };
    delete readers.connectionMarker;
    expect(() => assertCoverage(DESIGNER_THEME_STYLE_REGION_DISPOSITIONS, readers))
      .toThrow(/connectionMarker\/vanilla.*write site proves nothing; only a read site does/);
  });
  it('[P0] rejects promoting a non-projecting region without actual consumer proof', () => {
    expect(() => assertCoverage(DESIGNER_THEME_STYLE_REGION_DISPOSITIONS, consumers,
      [...PROJECTED_THEME_STYLE_REGIONS, 'minimap']))
      .toThrow(/minimap\/vanilla.*write site proves nothing; only a read site does/);
  });
  it('[P0] rejects an unread style bucket even when declarations and write-site inventories agree', async () => {
    const consumer = consumers.node!;
    const unread = { ...consumer, read: () => consumer.expected(false) };
    await expect(assertRepaint('vanilla', 'node', 'node', unread))
      .rejects.toThrow(/node\/vanilla.*write site proves nothing; only a read site does/);
  });
  it('[P0] all three actual adapters deliver the same unchanged compiled warning records in their original order', async () => {
    const compileScene = async (changed: boolean): Promise<WorkflowRendererScene> => {
      const result = await compile({
        profile: profileFor({
          controls: {}, minimap: { color: '#123456' },
          diagnosticWarning: { color: '#234567' }, diagnosticConflict: { color: '#345678' },
          selection: { backgroundColor: changed ? '#56789a' : '#456789',
            borderColor: changed ? '#654321' : '#123456' },
        }),
        workflow, design,
        registrations: [{ hostId: 'regions-115', routeId: 'regions-115', protocolVersion: 1,
          adapter: { id: 'regions-115', protocolVersion: 1, capabilities: [] } }],
      });
      if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
      const node = result.scene.nodes.find(node => node.id === 'first')!;
      return { ...result.scene, workflowPath: ['workspace', 'tenant', ...result.scene.workflowPath], selection: {
        nodes: [{ kind: 'node', workflowPath: node.workflowPath, id: node.id }], routes: [],
      } };
    };
    const initialScene = await compileScene(false);
    const changedScene = await compileScene(true);
    const warnings = initialScene.diagnostics.filter(record => record.code === 'DESIGNER_THEME_STYLE_NOT_PROJECTED');
    expect(warnings.map(record => record.safeDetails.region).sort())
      .toEqual(['controls', 'diagnosticConflict', 'diagnosticWarning', 'minimap', 'selection']);
    // The corpus has both original profile scope [] and the real missing-target workflow scope.
    expect(initialScene.diagnostics.some(record => record.workflowPath.length === 0)).toBe(true);
    expect(initialScene.diagnostics.some(record => record.workflowPath.length > 0)).toBe(true);
    for (const adapter of adapters) {
      const surface = await mounted(adapter, initialScene, 'all', { workflow, design });
      await vi.waitFor(() => expect(surface.deliveredDiagnostics, adapter).toEqual(initialScene.diagnostics));
      expect(paint(surface.node, ['outline-color']), adapter)
        .toEqual({ 'outline-color': cssValue('outline-color', '#123456') });
      expect(surface.readyContexts, adapter).toHaveLength(1);
      const replacementSurface = await surface.update(changedScene);
      const expectedRecords = [...initialScene.diagnostics, ...changedScene.diagnostics];
      await vi.waitFor(() => expect(replacementSurface.deliveredDiagnostics, adapter).toEqual(expectedRecords));
      expect(paint(replacementSurface.node, ['outline-color']), adapter)
        .toEqual({ 'outline-color': cssValue('outline-color', '#654321') });
      expect(replacementSurface.readyContexts, adapter).toHaveLength(1);
      expect(replacementSurface.readyContexts[0]!.workflowPath, adapter).toEqual(initialScene.workflowPath);
      expect(replacementSurface.diagnosticContexts, adapter).toHaveLength(expectedRecords.length);
      replacementSurface.diagnosticContexts.forEach((context, index) => {
        const record = expectedRecords[index]!;
        const scene = index < initialScene.diagnostics.length ? initialScene : changedScene;
        expect(context.diagnostic, adapter).toBe(record);
        expect(replacementSurface.deliveredDiagnostics[index], adapter).toBe(record);
        expect(context.workflowPath, adapter)
          .toEqual(record.workflowPath.length === 0 ? scene.workflowPath : record.workflowPath);
        expect(Object.isFrozen(record), adapter).toBe(true);
        expect(Object.isFrozen(record.safeDetails), adapter).toBe(true);
      });
      expect(warnings.every(record => record.workflowPath.length === 0), adapter).toBe(true);
    }
  });
});

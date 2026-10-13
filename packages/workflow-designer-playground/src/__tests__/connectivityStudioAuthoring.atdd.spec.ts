// @vitest-environment jsdom
/// <reference lib="dom" />
/**
 * Story 9.9 — author connectivity rules.
 *
 * Proved at the DOM through the public workspace: real sessions (studio, composition, history), the real vanilla
 * renderer on the canvas, the real core compiler, and the Connectivity rule authoring controls a keyboard user
 * actually reaches. Every appearance control is one of the published closed `DESIGNER_CONNECTIVITY_*` vocabularies,
 * a rule declaring neither endpoint is refused at the control, the resolved colour is shown (and painted by the
 * canvas) unchanged on edge, marker, source handle and target handle, and two conflicting rules show the
 * deterministic winner and the competing rule in `DESIGNER_CONNECTIVITY_RULE_PRECEDENCE` order. Every accepted edit
 * is exactly ONE history entry.
 */
import { afterEach, beforeEach, describe, expect, test, vi, type Mock } from 'vitest';
import {
  DESIGNER_CONNECTIVITY_EDGE_PATHS,
  DESIGNER_CONNECTIVITY_HANDLE_FORMS,
  DESIGNER_CONNECTIVITY_MARKER_FORMS,
  DESIGNER_CONNECTIVITY_MARKER_PLACEMENTS,
  DESIGNER_CONNECTIVITY_STROKES,
  compileDesignerProfile,
  defineWorkflowInteractionHandlers,
  deriveWorkflowInteractionAvailability,
  exportDesignerProfileYaml,
  type DesignerRegistration,
  type WorkflowDefinition,
  type WorkflowDesign,
  type WorkflowDesignerFacade,
  type WorkflowStep,
} from '@beehexa/workflow-designer-core';
import * as playground from '../index.js';

type Row = Readonly<Record<string, unknown>>;

interface TestStep extends WorkflowStep {
  readonly id: string;
  readonly name: string;
  readonly rootStep?: boolean;
}

const ROOT = 'order-flow';
const ROUTE_KEY = '$playground.sample-route';
const PAIR_COLOUR = '#7c3aed';
const SOURCE_COLOUR = '#0f766e';

const appearance = (color: string): Row => ({
  color,
  edge: { path: 'orthogonal', stroke: 'solid' },
  marker: { form: 'closed-triangle', placement: 'end' },
  sourceHandle: { form: 'circle' },
  targetHandle: { form: 'circle' },
});

const profile = (): Row => ({
  schemaVersion: 1,
  metadata: { id: 'story-9-9', name: 'Connectivity rule authoring' },
  activeThemeId: 'light',
  themes: {},
  tokens: {},
  shapes: {
    default: { geometry: 'rectangle', sizing: { mode: 'fixed', width: 200, height: 80 } },
    unknown: { geometry: 'rectangle', sizing: { mode: 'fixed', width: 200, height: 80 } },
    entry: { geometry: 'ellipse', sizing: { mode: 'fixed', width: 160, height: 80 } },
    card: { geometry: 'hexagon', sizing: { mode: 'fixed', width: 180, height: 90 } },
  },
  nodeRules: [
    { id: 'root-entry', enabled: true, priority: 10, matcher: { rootStep: true }, result: { shapeId: 'entry' } },
    { id: 'ship-card', enabled: true, priority: 5, matcher: { id: 'ship' }, result: { shapeId: 'card' } },
  ],
  connectivityRules: [
    { id: 'from-entry', enabled: true, priority: 10, selector: { sourceShapeId: 'entry' }, appearance: appearance(SOURCE_COLOUR) },
    {
      id: 'entry-to-card',
      enabled: true,
      priority: 10,
      selector: { sourceShapeId: 'entry', targetShapeId: 'card' },
      appearance: appearance(PAIR_COLOUR),
      description: 'Intake into a card',
    },
  ],
  canvas: {},
  sampleWorkflows: [],
});

/** receive (entry) → ship (card) → pack (default). */
const workflow = (): WorkflowDefinition<TestStep> => ({
  id: ROOT,
  name: 'Order flow',
  steps: [
    { id: 'receive', name: 'Receive order', rootStep: true, next: { routeKey: ROUTE_KEY, routes: { ok: 'ship' } } },
    { id: 'ship', name: 'Ship order', next: { routeKey: ROUTE_KEY, routes: { done: 'pack' } } },
    { id: 'pack', name: 'Pack order' },
  ],
});

const design = (): WorkflowDesign => ({ schemaVersion: 1, workflowPath: [ROOT], nodes: {}, edges: {} });

const registrations: readonly DesignerRegistration[] = Object.freeze([Object.freeze({
  hostId: 'story-9-9',
  routeId: ROOT,
  protocolVersion: 1,
  adapter: Object.freeze({ id: 'story-9-9-adapter', protocolVersion: 1, capabilities: Object.freeze([]) }),
})]);

const handlers = defineWorkflowInteractionHandlers({});
const availability = deriveWorkflowInteractionAvailability(handlers, {
  moveNode: false,
  resizeNode: false,
  editWaypoints: false,
  editNodeStyle: false,
  editEdgeStyle: false,
  collapseWorkflow: false,
});

const facadeFor = (currentDesign: () => WorkflowDesign) => {
  const writes = { applyDesign: vi.fn(), resetDesign: vi.fn(), relayout: vi.fn() };
  const designer = {
    getCurrentDesign: currentDesign,
    ...writes,
    focus: vi.fn(),
    navigate: vi.fn(),
    getInteractionAvailability: () => availability,
    dispose: vi.fn(),
  } as unknown as WorkflowDesignerFacade;
  return { designer, writes };
};

const mounted: Array<() => void> = [];
let resizeObserverDescriptor: PropertyDescriptor | undefined;
let bboxDescriptor: PropertyDescriptor | undefined;

beforeEach(() => {
  resizeObserverDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'ResizeObserver');
  Object.defineProperty(globalThis, 'ResizeObserver', {
    configurable: true,
    writable: true,
    value: class {
      public observe(): void {}
      public unobserve(): void {}
      public disconnect(): void {}
    },
  });
  bboxDescriptor = Object.getOwnPropertyDescriptor(SVGElement.prototype, 'getBBox');
  Object.defineProperty(SVGElement.prototype, 'getBBox', {
    configurable: true,
    value: () => ({ x: 0, y: 0, width: 40, height: 12 }),
  });
});

afterEach(() => {
  while (mounted.length > 0) mounted.pop()!();
  if (resizeObserverDescriptor === undefined) Reflect.deleteProperty(globalThis, 'ResizeObserver');
  else Object.defineProperty(globalThis, 'ResizeObserver', resizeObserverDescriptor);
  if (bboxDescriptor === undefined) Reflect.deleteProperty(SVGElement.prototype, 'getBBox');
  else Object.defineProperty(SVGElement.prototype, 'getBBox', bboxDescriptor);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

interface Mounted {
  readonly history: playground.PlaygroundWorkspaceHistorySession<TestStep>;
  readonly container: HTMLElement;
  readonly workspace: playground.PlaygroundWorkspaceMount<TestStep>;
  readonly writes: Readonly<Record<'applyDesign' | 'resetDesign' | 'relayout', Mock>>;
}

const mountStudio = async (
  initialDestination: playground.PlaygroundWorkspaceDestinationId = 'connectivity-studio',
): Promise<Mounted> => {
  const studio = playground.createPlaygroundProfileStudioSession<TestStep>({
    profile: profile(), workflow: workflow(), design: design(), registrations, initialFocus: { kind: 'theme' },
  });
  const composition = playground.createSampleWorkflowCompositionSession<TestStep>({
    profile: compileDesignerProfile(profile()), workflow: workflow(), design: design(), registrations,
  });
  expect((await studio.open()).ok).toBe(true);
  expect((await composition.open()).ok).toBe(true);
  const history = playground.createPlaygroundWorkspaceHistorySession<TestStep>({
    profileStudioSession: studio, compositionSession: composition, historyLimit: 100,
  });
  const { designer, writes } = facadeFor(() => history.getView().snapshot.state.design);
  const container = document.createElement('main');
  document.body.append(container);
  const workspace = playground.mountPlaygroundWorkspace<TestStep>({
    container,
    studioSession: studio,
    compositionSession: composition,
    historySession: history,
    renderers: {
      adapters: { vanilla: playground.createVanillaPlaygroundRendererAdapter<TestStep>({ designer, handlers }) },
      initialMode: 'vanilla',
    },
    initialDestination,
    initialViewportWidth: 1_280,
  });
  mounted.push(() => {
    workspace.dispose();
    container.remove();
  });
  await workspace.settleRenderer();
  return { history, container, workspace, writes };
};

const ruleRegion = (container: HTMLElement): HTMLElement => {
  const region = Array.from(container.querySelectorAll<HTMLElement>('[role="region"]'))
    .find(element => element.getAttribute('aria-label') === 'Connectivity rule authoring');
  expect(region, 'the Connectivity Studio publishes one Connectivity rule authoring region').toBeDefined();
  return region!;
};

const control = <T extends HTMLElement = HTMLInputElement>(container: HTMLElement, label: string): T => {
  const found = Array.from(ruleRegion(container).querySelectorAll<HTMLElement>('input, select, button, textarea'))
    .find(element => (element.getAttribute('aria-label') ?? element.textContent?.trim()) === label);
  expect(found, `connectivity control "${label}"`).toBeDefined();
  return found as T;
};

const labelled = (container: HTMLElement, label: string): HTMLElement => {
  const found = Array.from(ruleRegion(container).querySelectorAll<HTMLElement>('[aria-label]'))
    .find(element => element.getAttribute('aria-label') === label);
  expect(found, `connectivity element "${label}"`).toBeDefined();
  return found!;
};

const statusOf = (container: HTMLElement): HTMLElement => {
  const status = labelled(container, 'Connectivity rule authoring status');
  expect(status.getAttribute('role')).toBe('status');
  return status;
};

const descriptionOf = (container: HTMLElement, label: string): string => {
  const element = control<HTMLElement>(container, label);
  const ids = (element.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean);
  return ids.map(id => element.ownerDocument.getElementById(id)?.textContent ?? '').join(' ').trim();
};

const refusalOf = (container: HTMLElement, label: string): string | null =>
  control<HTMLElement>(container, label).getAttribute('aria-invalid') === 'true' ? descriptionOf(container, label) : null;

/** Keyboard path: focus the native control, set its value, commit it, wait for the edit and the canvas. */
const commit = async (mount: Mounted, label: string, value: string): Promise<void> => {
  const element = control<HTMLInputElement | HTMLSelectElement>(mount.container, label);
  element.focus();
  expect(document.activeElement).toBe(element);
  element.value = value;
  element.dispatchEvent(new Event('input', { bubbles: true }));
  element.dispatchEvent(new Event('change', { bubbles: true }));
  await mount.workspace.settleAuthoring();
};

/** Buttons and the Enabled checkbox: Enter/Space on a focused native control activates it as a click. */
const press = async (mount: Mounted, label: string): Promise<void> => {
  const element = control<HTMLButtonElement | HTMLInputElement>(mount.container, label);
  element.focus();
  element.click();
  await mount.workspace.settleAuthoring();
};

const createRule = async (mount: Mounted, id: string, source: string, target: string): Promise<void> => {
  await commit(mount, 'New rule ID', id);
  await commit(mount, 'New rule source shape', source);
  await commit(mount, 'New rule target shape', target);
  await press(mount, 'Create rule');
};

const depth = (mount: Mounted): number => mount.history.getView().undoDepth;
const rules = (mount: Mounted) => mount.history.getView().snapshot.state.profile.connectivityRules;
const ruleIds = (mount: Mounted): string[] => rules(mount).map(rule => rule.id);
const bytes = (mount: Mounted): string =>
  new TextDecoder().decode(exportDesignerProfileYaml(mount.history.getView().snapshot.state.profile));
const optionValues = (select: HTMLSelectElement): string[] => Array.from(select.options).map(option => option.value);
const routeBetween = (mount: Mounted, source: string, target: string) => {
  const route = mount.history.getView().snapshot.scene.routes
    .find(candidate => candidate.source.id === source && candidate.target.id === target);
  expect(route, `route ${source} → ${target}`).toBeDefined();
  return route!;
};

interface ShownTrace {
  readonly matches: readonly string[];
  readonly outcome: string;
  readonly paint: readonly string[];
  readonly summary: string;
  readonly diagnostics: readonly string[];
  readonly order: string;
}

const items = (element: HTMLElement): string[] =>
  Array.from(element.querySelectorAll('li')).map(item => item.textContent?.trim() ?? '');

const traceOf = (container: HTMLElement): ShownTrace => ({
  matches: items(labelled(container, 'Matched rules')),
  outcome: labelled(container, 'Connection outcome').textContent?.trim() ?? '',
  paint: items(labelled(container, 'Resolved paint')),
  summary: labelled(container, 'Paint summary').textContent?.trim() ?? '',
  diagnostics: items(labelled(container, 'Connection diagnostics')),
  order: labelled(container, 'Winner order').textContent?.trim() ?? '',
});

/** A colour as the DOM normalizes it in an inline style. */
const cssColour = (colour: string): string => {
  const probe = document.createElement('span');
  probe.style.backgroundColor = colour;
  return probe.style.backgroundColor;
};

/** What the vanilla canvas actually paints for one route: stroke, marker paint and both handle backgrounds. */
const canvasPaint = (mount: Mounted, routeId: string, sourcePortId: string, targetPortId: string) => {
  const stage = mount.container.querySelector<HTMLElement>('[data-playground-renderer-stage]')!;
  const path = Array.from(stage.querySelectorAll<SVGPathElement>('path[data-hexasync-route-id]'))
    .find(element => element.dataset.hexasyncRouteId === routeId);
  const marker = Array.from(stage.querySelectorAll<SVGMarkerElement>('marker[data-hexasync-route-marker]'))
    .find(element => element.dataset.hexasyncRouteMarker === routeId);
  const port = (id: string) => Array.from(stage.querySelectorAll<HTMLElement>('[data-hexasync-port-id]'))
    .find(element => element.dataset.hexasyncPortId === id);
  return {
    edge: path?.getAttribute('stroke') ?? null,
    pathForm: path?.dataset.connectionPath ?? null,
    markerForm: path?.dataset.markerForm ?? null,
    markerStroke: marker?.firstElementChild?.getAttribute('stroke') ?? null,
    sourceHandle: port(sourcePortId)?.style.backgroundColor ?? null,
    sourceHandleForm: port(sourcePortId)?.dataset.handleForm ?? null,
    targetHandle: port(targetPortId)?.style.backgroundColor ?? null,
    targetHandleForm: port(targetPortId)?.dataset.handleForm ?? null,
  };
};

describe('Story 9.9 — author connectivity rules', () => {
  test('[P0] the Connectivity Studio is implemented and is the only destination with connectivity controls; the canvas stays live (AC-1)', async () => {
    const mount = await mountStudio('workbench');
    expect(playground.PLAYGROUND_WORKSPACE_DESTINATIONS.find(destination => destination.id === 'connectivity-studio')
      ?.availability).toBe('implemented');
    const regionFor = () => Array.from(mount.container.querySelectorAll<HTMLElement>('[role="region"]'))
      .find(element => element.getAttribute('aria-label') === 'Connectivity rule authoring');
    expect(regionFor()?.hidden ?? true, 'Workbench shows no connectivity controls').toBe(true);
    mount.workspace.navigate('connectivity-studio');
    expect(regionFor()?.hidden).toBe(false);
    const statement = Array.from(mount.container.querySelectorAll<HTMLElement>('[role="region"]'))
      .find(element => element.getAttribute('aria-label') === 'Connectivity Studio status' && !element.hidden);
    expect(statement, 'the Connectivity Studio no longer says it is not yet implemented').toBeUndefined();
    mount.workspace.navigate('node-rule-studio');
    expect(regionFor()?.hidden, 'the Node Rule Studio shows no connectivity controls').toBe(true);
    expect(mount.container.querySelector('[data-playground-renderer-stage]')?.textContent).toContain('Receive order');
  });

  test('[P0] every appearance control is its closed vocabulary; endpoints choose among the declared shapes (AC-1)', async () => {
    const mount = await mountStudio();
    const editing = control<HTMLSelectElement>(mount.container, 'Editing rule');
    expect(editing.tagName).toBe('SELECT');
    expect(optionValues(editing), 'rules keep declaration order').toEqual(['from-entry', 'entry-to-card']);
    expect(editing.value).toBe('from-entry');
    expect(control<HTMLInputElement>(mount.container, 'New rule ID').type).toBe('text');
    const shapeChoices = ['', 'card', 'default', 'entry', 'unknown'];
    for (const label of ['New rule source shape', 'New rule target shape', 'Source shape', 'Target shape']) {
      const select = control<HTMLSelectElement>(mount.container, label);
      expect(select.tagName, label).toBe('SELECT');
      expect(optionValues(select), label).toEqual(shapeChoices);
      expect(select.options[0]?.textContent, `${label} names the empty choice`).toMatch(/any/i);
    }
    for (const [label, vocabulary] of [
      ['Edge path', DESIGNER_CONNECTIVITY_EDGE_PATHS],
      ['Edge stroke', DESIGNER_CONNECTIVITY_STROKES],
      ['Marker form', DESIGNER_CONNECTIVITY_MARKER_FORMS],
      ['Marker placement', DESIGNER_CONNECTIVITY_MARKER_PLACEMENTS],
      ['Source handle form', DESIGNER_CONNECTIVITY_HANDLE_FORMS],
      ['Target handle form', DESIGNER_CONNECTIVITY_HANDLE_FORMS],
    ] as const) {
      const select = control<HTMLSelectElement>(mount.container, label);
      expect(select.tagName, label).toBe('SELECT');
      expect(optionValues(select), label).toEqual([...vocabulary]);
    }
    const colour = control<HTMLInputElement>(mount.container, 'Colour');
    expect(colour.type).toBe('text');
    expect(descriptionOf(mount.container, 'Colour')).toMatch(/#rrggbb|rgb\(/i);
    const priority = control<HTMLInputElement>(mount.container, 'Priority');
    expect(priority.type).toBe('number');
    expect(priority.step).toBe('1');
    expect(control<HTMLInputElement>(mount.container, 'Enabled').type).toBe('checkbox');

    // The edited rule's committed declaration is what the controls show.
    expect(control<HTMLSelectElement>(mount.container, 'Source shape').value).toBe('entry');
    expect(control<HTMLSelectElement>(mount.container, 'Target shape').value).toBe('');
    expect(colour.value).toBe(SOURCE_COLOUR);
    expect(priority.value).toBe('10');
    expect(control<HTMLSelectElement>(mount.container, 'Edge path').value).toBe('orthogonal');
    expect(control<HTMLSelectElement>(mount.container, 'Marker form').value).toBe('closed-triangle');
    await commit(mount, 'Editing rule', 'entry-to-card');
    expect(control<HTMLSelectElement>(mount.container, 'Target shape').value).toBe('card');
    expect(control<HTMLInputElement>(mount.container, 'Colour').value).toBe(PAIR_COLOUR);
    expect(depth(mount), 'choosing the edited rule is not an edit').toBe(0);
  });

  test('[P0] creates source-only, target-only and pair rules as one entry each; a rule declaring neither endpoint is refused at the control (AC-1)', async () => {
    const mount = await mountStudio();
    const fallbackColour = mount.history.getView().snapshot.scene.theme.tokens['connection.stroke'];
    await createRule(mount, 'into-card', '', 'card');
    expect(depth(mount)).toBe(1);
    expect(rules(mount)[2]).toEqual({
      id: 'into-card',
      enabled: true,
      priority: 0,
      selector: { targetShapeId: 'card' },
      appearance: {
        color: fallbackColour,
        edge: { path: 'orthogonal', stroke: 'solid' },
        marker: { form: 'closed-triangle', placement: 'end' },
        sourceHandle: { form: 'circle' },
        targetHandle: { form: 'circle' },
      },
    });
    expect(control<HTMLSelectElement>(mount.container, 'Editing rule').value).toBe('into-card');
    await createRule(mount, 'out-of-card', 'card', '');
    await createRule(mount, 'card-to-default', 'card', 'default');
    expect(depth(mount)).toBe(3);
    expect(rules(mount).slice(3).map(rule => rule.selector)).toEqual([
      { sourceShapeId: 'card' }, { sourceShapeId: 'card', targetShapeId: 'default' },
    ]);
    expect(statusOf(mount.container).textContent).toContain('card-to-default');

    const snapshot = mount.history.getView().snapshot;
    await createRule(mount, 'nowhere', '', '');
    expect(depth(mount), 'a rule with neither endpoint is not applied').toBe(3);
    expect(mount.history.getView().snapshot).toBe(snapshot);
    expect(refusalOf(mount.container, 'New rule source shape')).toMatch(/endpoint/i);
    expect(statusOf(mount.container).textContent).toMatch(/endpoint/i);

    for (const [id, reason] of [['', /rule ID/i], [' pair', /spaces/i], ['into-card', /already/i]] as const) {
      await createRule(mount, id, 'entry', '');
      expect(depth(mount), `"${id}" is not applied`).toBe(3);
      expect(refusalOf(mount.container, 'New rule ID')).toMatch(reason);
    }

    // Editing an endpoint to "any" removes it; removing the last endpoint is refused at the control.
    await commit(mount, 'Editing rule', 'card-to-default');
    await commit(mount, 'Target shape', '');
    expect(depth(mount)).toBe(4);
    expect(rules(mount)[4]?.selector).toEqual({ sourceShapeId: 'card' });
    await commit(mount, 'Source shape', '');
    expect(depth(mount), 'the last endpoint cannot be removed').toBe(4);
    expect(refusalOf(mount.container, 'Source shape')).toMatch(/at least one endpoint/i);
    expect(rules(mount)[4]?.selector).toEqual({ sourceShapeId: 'card' });

    await press(mount, 'Delete rule');
    expect(depth(mount)).toBe(5);
    expect(ruleIds(mount)).toEqual(['from-entry', 'entry-to-card', 'into-card', 'out-of-card']);
  });

  test('[P0] the one resolved colour paints edge, marker, source handle and target handle, and the studio shows it does (AC-2)', async () => {
    const mount = await mountStudio();
    const route = routeBetween(mount, 'receive', 'ship');
    await commit(mount, 'Trace connection', route.id);
    expect(mount.history.getView().snapshot.state.selection.routes.map(identity => identity.id),
      'tracing a connection selects it').toEqual([route.id]);
    let trace = traceOf(mount.container);
    expect(trace.paint).toEqual([
      `Edge: ${PAIR_COLOUR}`, `Marker: ${PAIR_COLOUR}`, `Source handle: ${PAIR_COLOUR}`, `Target handle: ${PAIR_COLOUR}`,
    ]);
    expect(trace.summary).toMatch(new RegExp(`one colour.*${PAIR_COLOUR}.*edge.*marker.*source handle.*target handle`, 'i'));
    let painted = canvasPaint(mount, route.id, route.sourcePortId, route.targetPortId);
    expect(painted.edge).toBe(PAIR_COLOUR);
    expect(painted.markerStroke).toBe(PAIR_COLOUR);
    expect(painted.sourceHandle).toBe(cssColour(PAIR_COLOUR));
    expect(painted.targetHandle).toBe(cssColour(PAIR_COLOUR));

    // Editing the winner's appearance repaints all four parts live, with no manual refresh.
    await commit(mount, 'Editing rule', 'entry-to-card');
    for (const [label, value] of [
      ['Colour', '#dc2626'], ['Edge path', 'bezier'], ['Edge stroke', 'dashed'], ['Marker form', 'diamond'],
      ['Marker placement', 'both'], ['Source handle form', 'square'], ['Target handle form', 'pill'],
    ] as const) {
      const before = depth(mount);
      await commit(mount, label, value);
      expect(depth(mount), `${label} is one entry`).toBe(before + 1);
    }
    expect(rules(mount)[1]?.appearance).toEqual({
      color: '#dc2626',
      edge: { path: 'bezier', stroke: 'dashed' },
      marker: { form: 'diamond', placement: 'both' },
      sourceHandle: { form: 'square' },
      targetHandle: { form: 'pill' },
    });
    trace = traceOf(mount.container);
    expect(trace.paint).toEqual(['Edge: #dc2626', 'Marker: #dc2626', 'Source handle: #dc2626', 'Target handle: #dc2626']);
    expect(trace.summary).toMatch(/one colour.*#dc2626/i);
    const repainted = routeBetween(mount, 'receive', 'ship');
    painted = canvasPaint(mount, repainted.id, repainted.sourcePortId, repainted.targetPortId);
    expect(painted).toEqual({
      edge: '#dc2626',
      pathForm: 'bezier',
      markerForm: 'diamond',
      markerStroke: '#dc2626',
      sourceHandle: cssColour('#dc2626'),
      sourceHandleForm: 'square',
      targetHandle: cssColour('#dc2626'),
      targetHandleForm: 'pill',
    });

    // Invalid paint is refused at the control, naming the accepted paints.
    for (const value of ['red', '#12', '']) {
      const before = depth(mount);
      await commit(mount, 'Colour', value);
      expect(depth(mount), `colour "${value}" is not applied`).toBe(before);
      expect(refusalOf(mount.container, 'Colour'), value).toMatch(/#rrggbb/i);
    }
    expect(rules(mount)[1]?.appearance.color).toBe('#dc2626');
  });

  test('[P0] two conflicting rules show the deterministic winner and the competing rule in endpoint-specificity order (AC-3)', async () => {
    const mount = await mountStudio();
    const route = routeBetween(mount, 'receive', 'ship');
    await commit(mount, 'Trace connection', route.id);
    let trace = traceOf(mount.container);
    expect(trace.order).toMatch(/priority.*endpoint specificity.*declaration index.*rule ID/i);
    expect(trace.matches).toHaveLength(2);
    // Equal priority: the pair rule (both endpoints) wins although it is declared later.
    expect(trace.matches[0]).toMatch(/entry-to-card.*priority 10.*endpoint specificity 2.*declaration index 1.*winner/i);
    expect(trace.matches[1]).toMatch(/from-entry.*priority 10.*endpoint specificity 1.*declaration index 0/i);
    expect(trace.matches[1]).not.toMatch(/winner/i);
    expect(trace.matches[1]).toMatch(/competing/i);
    expect(trace.outcome).toMatch(/entry-to-card/);
    expect(trace.diagnostics.join(' ')).toMatch(/DESIGNER_CONNECTIVITY_RULE_MULTI_MATCH/);

    // A priority edit flips the winner live.
    await commit(mount, 'Editing rule', 'from-entry');
    await commit(mount, 'Priority', '20');
    expect(depth(mount)).toBe(1);
    trace = traceOf(mount.container);
    expect(trace.matches[0]).toMatch(/from-entry.*priority 20.*endpoint specificity 1.*winner/i);
    expect(trace.matches[1]).toMatch(/entry-to-card.*competing/i);
    expect(trace.paint[0]).toBe(`Edge: ${SOURCE_COLOUR}`);

    // Disabling the winner leaves one match and no conflict.
    await press(mount, 'Enabled');
    expect(depth(mount)).toBe(2);
    expect(rules(mount)[0]?.enabled).toBe(false);
    trace = traceOf(mount.container);
    expect(trace.matches).toHaveLength(1);
    expect(trace.matches[0]).toMatch(/entry-to-card.*winner/i);
    expect(trace.diagnostics.join(' ')).not.toMatch(/MULTI_MATCH/);
    await press(mount, 'Enabled');

    // A canvas selection retargets the trace; an unmatched connection states the theme fallback.
    const other = routeBetween(mount, 'ship', 'pack');
    const identity = Object.freeze({ kind: 'route' as const, workflowPath: Object.freeze([ROOT]), id: other.id });
    mount.history.setSelection(Object.freeze({ nodes: Object.freeze([]), routes: Object.freeze([identity]), focus: identity }));
    await mount.workspace.settleAuthoring();
    expect(control<HTMLSelectElement>(mount.container, 'Trace connection').value).toBe(other.id);
    trace = traceOf(mount.container);
    expect(trace.matches.join(' ')).toMatch(/no enabled rule matched/i);
    expect(trace.outcome).toMatch(/fallback/i);
  });

  test('[P0] reorders rules, which changes the declaration index in the trace; edges and bad priorities are refused (AC-1, AC-3)', async () => {
    const mount = await mountStudio();
    await commit(mount, 'Trace connection', routeBetween(mount, 'receive', 'ship').id);
    await commit(mount, 'Editing rule', 'entry-to-card');
    await press(mount, 'Move rule up');
    expect(depth(mount)).toBe(1);
    expect(ruleIds(mount)).toEqual(['entry-to-card', 'from-entry']);
    expect(traceOf(mount.container).matches[0]).toMatch(/entry-to-card.*declaration index 0/);
    expect(traceOf(mount.container).matches[1]).toMatch(/from-entry.*declaration index 1/);

    const revision = mount.history.getView().revision;
    await press(mount, 'Move rule up');
    expect(mount.history.getView().revision, 'the refusal never reaches the history session').toBe(revision);
    expect(descriptionOf(mount.container, 'Move rule up')).toMatch(/first/i);
    await commit(mount, 'Editing rule', 'from-entry');
    await press(mount, 'Move rule down');
    expect(descriptionOf(mount.container, 'Move rule down')).toMatch(/last/i);
    expect(mount.history.getView().revision).toBe(revision);

    for (const value of ['1.5', String(Number.MAX_SAFE_INTEGER + 2), '']) {
      const before = depth(mount);
      await commit(mount, 'Priority', value);
      expect(depth(mount), `priority "${value}" is not applied`).toBe(before);
      expect(refusalOf(mount.container, 'Priority'), value).toMatch(/whole number/i);
    }
  });

  test('[P0] the same rule edits replay to byte-identical profiles; undo then redo restores identical bytes (AC-1)', async () => {
    const run = async (): Promise<{ mount: Mounted; trail: string[] }> => {
      const mount = await mountStudio();
      const trail = [bytes(mount)];
      await createRule(mount, 'pair', 'entry', 'card');
      trail.push(bytes(mount));
      for (const [label, value] of [
        ['Priority', '7'], ['Colour', 'rgb(220 38 38)'], ['Edge stroke', 'dotted'], ['Marker form', 'none'],
        ['Editing rule', 'entry-to-card'], ['Target shape', 'default'],
      ] as const) {
        await commit(mount, label, value);
        if (label !== 'Editing rule') trail.push(bytes(mount));
      }
      await press(mount, 'Move rule down');
      trail.push(bytes(mount));
      await press(mount, 'Enabled');
      trail.push(bytes(mount));
      await commit(mount, 'Editing rule', 'from-entry');
      await press(mount, 'Delete rule');
      trail.push(bytes(mount));
      return { mount, trail };
    };
    const first = await run();
    const second = await run();
    expect(second.trail).toEqual(first.trail);
    expect(new Set(first.trail).size, 'every edit changed the bytes').toBe(first.trail.length);
    expect(first.mount.history.getView().undoDepth).toBe(first.trail.length - 1);
    // The untouched description survives every rewrite of its rule.
    expect(rules(first.mount).find(rule => rule.id === 'entry-to-card')?.description).toBe('Intake into a card');
    for (let index = first.trail.length - 2; index >= 0; index -= 1) {
      await first.mount.history.undo();
      expect(bytes(first.mount)).toBe(first.trail[index]);
    }
    for (let index = 1; index < first.trail.length; index += 1) {
      await first.mount.history.redo();
      expect(bytes(first.mount)).toBe(first.trail[index]);
    }
  }, 30_000);

  test('[P1] every connectivity affordance is a labelled native control, focus survives re-render, outcomes are announced (AC-1)', async () => {
    const mount = await mountStudio();
    const region = ruleRegion(mount.container);
    const controls = Array.from(region.querySelectorAll<HTMLElement>('button, input, select, textarea'));
    expect(controls.length).toBeGreaterThanOrEqual(20);
    for (const element of controls) {
      const name = element.getAttribute('aria-label') ?? element.textContent?.trim() ?? '';
      expect(name.length, `${element.outerHTML.slice(0, 80)} has an accessible name`).toBeGreaterThan(0);
      expect(element.tabIndex, `${name} is in the tab order`).toBeGreaterThanOrEqual(0);
    }
    expect(region.querySelectorAll('[onclick], div[role="button"], span[role="button"]').length).toBe(0);
    const colour = control<HTMLInputElement>(mount.container, 'Colour');
    await commit(mount, 'Colour', '#2563eb');
    expect(control<HTMLInputElement>(mount.container, 'Colour')).toBe(colour);
    expect(document.activeElement).toBe(colour);
    const status = statusOf(mount.container);
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toMatch(/from-entry/);
  });

  test('[P0] connectivity edits land only in playground state; nothing is written elsewhere', async () => {
    const mount = await mountStudio();
    const fetchSpy = vi.fn(async () => new Response(''));
    vi.stubGlobal('fetch', fetchSpy);
    const storageBefore = JSON.stringify({ ...localStorage });
    await createRule(mount, 'pair', 'entry', 'card');
    await commit(mount, 'Priority', '3');
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(mount.writes.applyDesign).not.toHaveBeenCalled();
    expect(mount.writes.resetDesign).not.toHaveBeenCalled();
    expect(mount.writes.relayout).not.toHaveBeenCalled();
    expect(JSON.stringify({ ...localStorage })).toBe(storageBefore);
    expect(rules(mount)[2]).toMatchObject({ id: 'pair', priority: 3 });
  });
});

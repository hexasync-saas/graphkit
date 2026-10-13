// @vitest-environment jsdom
/// <reference lib="dom" />
/**
 * Story 9.7 — author the shape catalogue.
 *
 * Proved at the DOM through the public workspace: real sessions (studio, composition, history), the real vanilla
 * renderer on the canvas, and the Shape authoring controls a keyboard user actually reaches. Geometry choices and
 * dimension bounds are checked against the published profile contract (`DESIGNER_SHAPE_GEOMETRY_KINDS`,
 * `DESIGNER_SHAPE_DIMENSION_MIN`/`MAX`), every accepted edit is exactly ONE history entry, every invalid value is
 * refused at the control with its reason, and a shape a node rule still references cannot be deleted.
 */
import { afterEach, beforeEach, describe, expect, test, vi, type Mock } from 'vitest';
import {
  DESIGNER_SHAPE_DIMENSION_MAX,
  DESIGNER_SHAPE_DIMENSION_MIN,
  DESIGNER_SHAPE_GEOMETRY_KINDS,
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
const BOUNDS = new RegExp(`from ${DESIGNER_SHAPE_DIMENSION_MIN} to ${DESIGNER_SHAPE_DIMENSION_MAX}`);

const profile = (): Row => ({
  schemaVersion: 1,
  metadata: { id: 'story-9-7', name: 'Shape authoring' },
  activeThemeId: 'light',
  themes: {},
  tokens: {},
  shapes: {
    default: { geometry: 'rectangle', sizing: { mode: 'fixed', width: 200, height: 80 } },
    unknown: { geometry: 'rectangle', sizing: { mode: 'fixed', width: 200, height: 80 } },
    card: { geometry: 'hexagon', sizing: { mode: 'resizable', initialWidth: 180, initialHeight: 90 } },
    spare: { geometry: 'ellipse', sizing: { mode: 'fixed', width: 120, height: 60 } },
  },
  nodeRules: [
    { id: 'ship-card', enabled: true, priority: 20, matcher: { id: 'ship' }, result: { shapeId: 'card' } },
    { id: 'ship-card-fallback', enabled: true, priority: 10, matcher: { id: 'ship' }, result: { shapeId: 'card' } },
  ],
  connectivityRules: [],
  canvas: {},
  sampleWorkflows: [],
});

const workflow = (): WorkflowDefinition<TestStep> => ({
  id: ROOT,
  name: 'Order flow',
  steps: [
    { id: 'receive', name: 'Receive order', rootStep: true, next: { routeKey: ROUTE_KEY, routes: { ok: 'ship' } } },
    { id: 'ship', name: 'Ship order' },
  ],
});

const design = (): WorkflowDesign => ({ schemaVersion: 1, workflowPath: [ROOT], nodes: {}, edges: {} });

const registrations: readonly DesignerRegistration[] = Object.freeze([Object.freeze({
  hostId: 'story-9-7',
  routeId: ROOT,
  protocolVersion: 1,
  adapter: Object.freeze({ id: 'story-9-7-adapter', protocolVersion: 1, capabilities: Object.freeze([]) }),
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
  initialDestination: playground.PlaygroundWorkspaceDestinationId = 'shape-studio',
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

const shapeRegion = (container: HTMLElement): HTMLElement => {
  const region = Array.from(container.querySelectorAll<HTMLElement>('[role="region"]'))
    .find(element => element.getAttribute('aria-label') === 'Shape authoring');
  expect(region, 'the Shape Studio publishes one Shape authoring region').toBeDefined();
  return region!;
};

const control = <T extends HTMLElement = HTMLInputElement>(container: HTMLElement, label: string): T => {
  const found = Array.from(shapeRegion(container).querySelectorAll<HTMLElement>('input, select, button'))
    .find(element => (element.getAttribute('aria-label') ?? element.textContent?.trim()) === label);
  expect(found, `shape control "${label}"`).toBeDefined();
  return found as T;
};

const statusOf = (container: HTMLElement): HTMLElement => {
  const status = Array.from(shapeRegion(container).querySelectorAll<HTMLElement>('[role="status"]'))
    .find(element => element.getAttribute('aria-label') === 'Shape authoring status');
  expect(status, 'shape outcomes are announced in a status').toBeDefined();
  return status!;
};

/** The text a control is described by. */
const descriptionOf = (container: HTMLElement, label: string): string => {
  const element = control<HTMLElement>(container, label);
  const ids = (element.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean);
  return ids.map(id => element.ownerDocument.getElementById(id)?.textContent ?? '').join(' ').trim();
};

/** The reason a control carries for its refusal: aria-invalid plus the text it is described by. */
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

const press = async (mount: Mounted, label: string): Promise<void> => {
  const element = control<HTMLButtonElement>(mount.container, label);
  element.focus();
  element.click();
  await mount.workspace.settleAuthoring();
};

const createShape = async (mount: Mounted, id: string, geometry: string): Promise<void> => {
  await commit(mount, 'New shape ID', id);
  await commit(mount, 'New shape geometry', geometry);
  await press(mount, 'Create shape');
};

const depth = (mount: Mounted): number => mount.history.getView().undoDepth;
const shapes = (mount: Mounted) => mount.history.getView().snapshot.state.profile.shapes;
const bytes = (mount: Mounted): string =>
  new TextDecoder().decode(exportDesignerProfileYaml(mount.history.getView().snapshot.state.profile));
const nodeArticle = (mount: Mounted, name: string): HTMLElement => {
  const article = Array.from(mount.container.querySelectorAll<HTMLElement>(
    '[data-playground-renderer-stage] article[data-hexasync-node-id]',
  )).find(element => element.textContent?.includes(name));
  expect(article, `the vanilla renderer paints "${name}"`).toBeDefined();
  return article!;
};
const optionValues = (select: HTMLSelectElement): string[] => Array.from(select.options).map(option => option.value);
const DIMENSION_LABELS = ['Width', 'Height', 'Minimum width', 'Minimum height', 'Maximum width', 'Maximum height'];

describe('Story 9.7 — author the shape catalogue', () => {
  test('[P0] the Shape Studio is implemented and is the only destination with shape controls; the canvas stays live (AC-1)', async () => {
    const mount = await mountStudio('workbench');
    expect(playground.PLAYGROUND_WORKSPACE_DESTINATIONS.find(destination => destination.id === 'shape-studio')?.availability)
      .toBe('implemented');
    const regionFor = () => Array.from(mount.container.querySelectorAll<HTMLElement>('[role="region"]'))
      .find(element => element.getAttribute('aria-label') === 'Shape authoring');
    expect(regionFor()?.hidden ?? true, 'Workbench shows no shape controls').toBe(true);
    mount.workspace.navigate('shape-studio');
    expect(regionFor()?.hidden).toBe(false);
    const statement = Array.from(mount.container.querySelectorAll<HTMLElement>('[role="region"]'))
      .find(element => element.getAttribute('aria-label') === 'Shape Studio status' && !element.hidden);
    expect(statement, 'the Shape Studio no longer says it is not yet implemented').toBeUndefined();
    mount.workspace.navigate('theme-studio');
    expect(regionFor()?.hidden, 'the Theme Studio shows no shape controls').toBe(true);
    expect(mount.container.querySelector('[data-playground-renderer-stage]')?.textContent).toContain('Receive order');
  });

  test('[P0] every shape control has the input the contract declares: ten geometries, two sizing modes, bounded dimensions (AC-1)', async () => {
    const mount = await mountStudio();
    const editing = control<HTMLSelectElement>(mount.container, 'Editing shape');
    expect(editing.tagName).toBe('SELECT');
    expect(optionValues(editing)).toEqual(['card', 'default', 'spare', 'unknown']);
    for (const label of ['Geometry', 'New shape geometry']) {
      const select = control<HTMLSelectElement>(mount.container, label);
      expect(select.tagName, label).toBe('SELECT');
      expect(optionValues(select).filter(Boolean), label).toEqual([...DESIGNER_SHAPE_GEOMETRY_KINDS]);
    }
    expect(DESIGNER_SHAPE_GEOMETRY_KINDS).toHaveLength(10);
    const sizing = control<HTMLSelectElement>(mount.container, 'Sizing');
    expect(sizing.tagName).toBe('SELECT');
    expect(optionValues(sizing)).toEqual(['fixed', 'resizable']);
    for (const label of DIMENSION_LABELS) {
      const input = control<HTMLInputElement>(mount.container, label);
      expect(input.type, `${label} is numeric`).toBe('number');
      expect(input.min, `${label} minimum`).toBe(String(DESIGNER_SHAPE_DIMENSION_MIN));
      expect(input.max, `${label} maximum`).toBe(String(DESIGNER_SHAPE_DIMENSION_MAX));
    }
    expect(control<HTMLInputElement>(mount.container, 'Content key').type).toBe('text');
    expect(control<HTMLInputElement>(mount.container, 'New shape ID').type).toBe('text');

    // The selected shape's committed declaration is what the controls show.
    expect(editing.value).toBe('card');
    expect(control<HTMLSelectElement>(mount.container, 'Geometry').value).toBe('hexagon');
    expect(sizing.value).toBe('resizable');
    expect(control<HTMLInputElement>(mount.container, 'Width').value).toBe('180');
    expect(control<HTMLInputElement>(mount.container, 'Height').value).toBe('90');
  });

  test('[P0] creates a shape as one entry and refuses bad identities at the control (AC-1)', async () => {
    const mount = await mountStudio();
    await createShape(mount, 'badge', 'hexagon');
    expect(depth(mount)).toBe(1);
    expect(shapes(mount).badge).toEqual({ geometry: 'hexagon', sizing: { mode: 'fixed', width: 160, height: 80 } });
    expect(control<HTMLSelectElement>(mount.container, 'Editing shape').value).toBe('badge');
    await createShape(mount, 'dot', 'circle');
    expect(shapes(mount).dot).toEqual({ geometry: 'circle', sizing: { mode: 'fixed', width: 80, height: 80 } });
    expect(depth(mount)).toBe(2);
    expect(statusOf(mount.container).textContent).toContain('dot');

    for (const [id, reason] of [['', /shape ID/i], [' badge', /spaces/i], ['badge', /already/i]] as const) {
      const snapshot = mount.history.getView().snapshot;
      await createShape(mount, id, 'rectangle');
      expect(depth(mount), `"${id}" is not applied`).toBe(2);
      expect(mount.history.getView().snapshot).toBe(snapshot);
      expect(refusalOf(mount.container, 'New shape ID')).toMatch(reason);
      expect(statusOf(mount.container).textContent).toMatch(reason);
    }
  });

  test('[P0] chooses among all ten version-1 geometries, and refuses an equal-axis geometry on unequal sizes (AC-1)', async () => {
    const mount = await mountStudio();
    await createShape(mount, 'tile', 'square');
    expect(shapes(mount).tile?.sizing).toEqual({ mode: 'fixed', width: 80, height: 80 });
    let expected = 1;
    for (const geometry of DESIGNER_SHAPE_GEOMETRY_KINDS) {
      if (geometry === 'square') continue;
      await commit(mount, 'Geometry', geometry);
      expected += 1;
      expect(depth(mount), geometry).toBe(expected);
      expect(shapes(mount).tile?.geometry).toBe(geometry);
    }
    await commit(mount, 'Geometry', 'rectangle');
    await commit(mount, 'Width', '120');
    expect(shapes(mount).tile?.sizing).toEqual({ mode: 'fixed', width: 120, height: 80 });
    const settled = depth(mount);
    for (const geometry of ['circle', 'square']) {
      await commit(mount, 'Geometry', geometry);
      expect(depth(mount), `${geometry} on 120×80 is not applied`).toBe(settled);
      expect(shapes(mount).tile?.geometry).toBe('rectangle');
      expect(refusalOf(mount.container, 'Geometry')).toMatch(/equal/i);
    }
  });

  test('[P0] sets exact size: one entry, the canvas node resizes, published bounds are enforced at the control (AC-1)', async () => {
    const mount = await mountStudio();
    const before = bytes(mount);
    await commit(mount, 'Editing shape', 'default');
    expect(depth(mount), 'choosing the shape to edit is not an edit').toBe(0);
    expect(control<HTMLSelectElement>(mount.container, 'Sizing').value).toBe('fixed');
    expect(nodeArticle(mount, 'Receive order').style.width).toBe('200px');
    await commit(mount, 'Width', '240');
    await commit(mount, 'Height', '96');
    expect(depth(mount)).toBe(2);
    expect(shapes(mount).default?.sizing).toEqual({ mode: 'fixed', width: 240, height: 96 });
    expect(nodeArticle(mount, 'Receive order').style.width).toBe('240px');
    expect(nodeArticle(mount, 'Receive order').style.height).toBe('96px');

    for (const [label, value] of [
      ['Width', String(DESIGNER_SHAPE_DIMENSION_MIN - 1)],
      ['Height', String(DESIGNER_SHAPE_DIMENSION_MAX + 1)],
      ['Width', ''],
    ] as const) {
      const snapshot = mount.history.getView().snapshot;
      await commit(mount, label, value);
      expect(depth(mount), `${label}=${value} is not applied`).toBe(2);
      expect(mount.history.getView().snapshot).toBe(snapshot);
      expect(refusalOf(mount.container, label), `${label}=${value}`).toMatch(BOUNDS);
    }
    // Bounds belong to resizable shapes; a fixed shape says so where the user reaches for them.
    for (const label of DIMENSION_LABELS.slice(2)) {
      expect(control<HTMLInputElement>(mount.container, label).disabled, label).toBe(true);
      expect(descriptionOf(mount.container, label), label).toMatch(/resizable/i);
    }
    await commit(mount, 'Width', '200');
    expect(refusalOf(mount.container, 'Width'), 'an accepted value clears the refusal').toBeNull();
    await mount.history.undo();
    await mount.history.undo();
    await mount.history.undo();
    expect(bytes(mount)).toBe(before);
  });

  test('[P0] resizable shapes take optional minimum and maximum bounds; contradictions are refused at the control (AC-1)', async () => {
    const mount = await mountStudio();
    expect(control<HTMLInputElement>(mount.container, 'Minimum width').disabled).toBe(false);
    await commit(mount, 'Minimum width', '100');
    await commit(mount, 'Maximum width', '300');
    await commit(mount, 'Minimum height', '40');
    expect(depth(mount)).toBe(3);
    expect(shapes(mount).card?.sizing).toEqual({
      mode: 'resizable', initialWidth: 180, initialHeight: 90, minWidth: 100, minHeight: 40, maxWidth: 300,
    });
    for (const [label, value, reason] of [
      ['Minimum width', '400', /minimum.*maximum|exceed/i],
      ['Width', '50', /bounds|minimum/i],
      ['Maximum width', '0', BOUNDS],
    ] as const) {
      await commit(mount, label, value);
      expect(depth(mount), `${label}=${value} is not applied`).toBe(3);
      expect(refusalOf(mount.container, label), `${label}=${value}`).toMatch(reason);
    }
    await commit(mount, 'Maximum width', '');
    expect(shapes(mount).card?.sizing).not.toHaveProperty('maxWidth');
    expect(depth(mount)).toBe(4);

    // Switching mode carries the size across; fixed sizing has no bounds.
    await commit(mount, 'Sizing', 'fixed');
    expect(shapes(mount).card?.sizing).toEqual({ mode: 'fixed', width: 180, height: 90 });
    await commit(mount, 'Sizing', 'resizable');
    expect(shapes(mount).card?.sizing).toEqual({ mode: 'resizable', initialWidth: 180, initialHeight: 90 });
    expect(depth(mount)).toBe(6);

    // Square and circle keep equal axes: one axis edit sets both.
    await createShape(mount, 'tile', 'square');
    await commit(mount, 'Width', '120');
    expect(shapes(mount).tile?.sizing).toEqual({ mode: 'fixed', width: 120, height: 120 });
    expect(depth(mount)).toBe(8);
  });

  test('[P0] sets and clears the shape content key; a blank key is refused at the control (AC-1)', async () => {
    const mount = await mountStudio();
    await commit(mount, 'Content key', 'card.body');
    expect(depth(mount)).toBe(1);
    expect(shapes(mount).card?.contentKey).toBe('card.body');
    await commit(mount, 'Content key', '   ');
    expect(depth(mount)).toBe(1);
    expect(refusalOf(mount.container, 'Content key')).toMatch(/blank/i);
    await commit(mount, 'Content key', '');
    expect(depth(mount)).toBe(2);
    expect(shapes(mount).card).not.toHaveProperty('contentKey');
  });

  test('[P0] deleting a shape a node rule references is refused naming every referencing rule (AC-2)', async () => {
    const mount = await mountStudio();
    const revision = mount.history.getView().revision;
    expect(control<HTMLSelectElement>(mount.container, 'Editing shape').value).toBe('card');
    await press(mount, 'Delete shape');
    expect(mount.history.getView().revision, 'the refusal never reaches the history session').toBe(revision);
    expect(Object.keys(shapes(mount))).toContain('card');
    for (const text of [descriptionOf(mount.container, 'Delete shape'), statusOf(mount.container).textContent ?? '']) {
      expect(text).toContain('ship-card');
      expect(text).toContain('ship-card-fallback');
    }

    for (const fallback of ['default', 'unknown']) {
      await commit(mount, 'Editing shape', fallback);
      await press(mount, 'Delete shape');
      expect(Object.keys(shapes(mount)), fallback).toContain(fallback);
      expect(descriptionOf(mount.container, 'Delete shape'), fallback).toMatch(/fallback/i);
    }
    const missing = await mount.workspace.authorShape({ kind: 'deleteShape', shapeId: 'nope' });
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.diagnostics[0]?.safeMessage).toMatch(/not declared/i);
    expect(mount.history.getView().revision).toBe(revision);

    await commit(mount, 'Editing shape', 'spare');
    await press(mount, 'Delete shape');
    expect(depth(mount)).toBe(1);
    expect(Object.keys(shapes(mount))).not.toContain('spare');
    expect(optionValues(control<HTMLSelectElement>(mount.container, 'Editing shape'))).toEqual(['card', 'default', 'unknown']);
    expect(descriptionOf(mount.container, 'Delete shape')).not.toMatch(/fallback|ship-card/);
  });

  test('[P0] the same shape edits replay to byte-identical profiles; undo then redo restores identical bytes (AC-1)', async () => {
    const run = async (): Promise<{ mount: Mounted; trail: string[] }> => {
      const mount = await mountStudio();
      const trail = [bytes(mount)];
      await createShape(mount, 'badge', 'diamond');
      trail.push(bytes(mount));
      for (const [label, value] of [
        ['Width', '150'], ['Sizing', 'resizable'], ['Maximum height', '200'], ['Content key', 'badge.body'],
        ['Editing shape', 'spare'], ['Geometry', 'triangle-left'],
      ] as const) {
        await commit(mount, label, value);
        if (label !== 'Editing shape') trail.push(bytes(mount));
      }
      await press(mount, 'Delete shape');
      trail.push(bytes(mount));
      return { mount, trail };
    };
    const first = await run();
    const second = await run();
    expect(second.trail).toEqual(first.trail);
    expect(first.mount.history.getView().undoDepth).toBe(first.trail.length - 1);
    for (let index = first.trail.length - 2; index >= 0; index -= 1) {
      await first.mount.history.undo();
      expect(bytes(first.mount)).toBe(first.trail[index]);
    }
    for (let index = 1; index < first.trail.length; index += 1) {
      await first.mount.history.redo();
      expect(bytes(first.mount)).toBe(first.trail[index]);
    }
  });

  test('[P1] every shape affordance is a labelled native control, focus survives re-render, outcomes are announced (AC-1)', async () => {
    const mount = await mountStudio();
    const region = shapeRegion(mount.container);
    const controls = Array.from(region.querySelectorAll<HTMLElement>('button, input, select'));
    expect(controls.length).toBeGreaterThanOrEqual(DIMENSION_LABELS.length + 7);
    for (const element of controls) {
      const name = element.getAttribute('aria-label') ?? element.textContent?.trim() ?? '';
      expect(name.length, `${element.outerHTML.slice(0, 80)} has an accessible name`).toBeGreaterThan(0);
      expect(element.tabIndex, `${name} is in the tab order`).toBeGreaterThanOrEqual(0);
    }
    expect(region.querySelectorAll('[onclick], div[role="button"], span[role="button"]').length).toBe(0);
    const width = control<HTMLInputElement>(mount.container, 'Width');
    await commit(mount, 'Width', '190');
    expect(control<HTMLInputElement>(mount.container, 'Width')).toBe(width);
    expect(document.activeElement).toBe(width);
    const status = statusOf(mount.container);
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toMatch(/card/);
  });

  test('[P0] shape edits land only in playground state; nothing is written elsewhere', async () => {
    const mount = await mountStudio();
    const fetchSpy = vi.fn(async () => new Response(''));
    vi.stubGlobal('fetch', fetchSpy);
    const storageBefore = JSON.stringify({ ...localStorage });
    await createShape(mount, 'badge', 'triangle-up');
    await commit(mount, 'Height', '70');
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(mount.writes.applyDesign).not.toHaveBeenCalled();
    expect(mount.writes.resetDesign).not.toHaveBeenCalled();
    expect(mount.writes.relayout).not.toHaveBeenCalled();
    expect(JSON.stringify({ ...localStorage })).toBe(storageBefore);
    expect(shapes(mount).badge?.sizing).toEqual({ mode: 'fixed', width: 160, height: 70 });
  });
});

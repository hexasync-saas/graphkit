// @vitest-environment jsdom
/// <reference lib="dom" />
/**
 * Story 9.5 — author a workflow design.
 *
 * Proved at the DOM through the public workspace: real sessions (studio, composition, history), the real vanilla
 * renderer on the canvas, and the Workflow Authoring controls a keyboard user actually reaches. Every command
 * must land as exactly ONE history entry, replay byte-identically and write nowhere but playground state.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  compileDesignerProfile,
  defineWorkflowInteractionHandlers,
  deriveWorkflowInteractionAvailability,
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
  readonly subWorkflowId?: string;
}

const ROOT = 'order-flow';
const ROUTE_KEY = '$playground.sample-route';
const route = (routes: Readonly<Record<string, string>>) => ({ routeKey: ROUTE_KEY, routes });

const profile = (): Row => ({
  schemaVersion: 1,
  metadata: { id: 'story-9-5', name: 'Authoring' },
  activeThemeId: 'light',
  themes: {},
  tokens: {},
  shapes: {
    default: {
      geometry: 'rectangle',
      sizing: { mode: 'resizable', initialWidth: 200, initialHeight: 80, minWidth: 120, minHeight: 60, maxWidth: 480, maxHeight: 240 },
    },
    unknown: { geometry: 'rectangle', sizing: { mode: 'fixed', width: 200, height: 80 } },
    badge: { geometry: 'rectangle', sizing: { mode: 'fixed', width: 160, height: 64 } },
  },
  nodeRules: [{ id: 'ship-badge', enabled: true, priority: 20, matcher: { id: 'ship' }, result: { shapeId: 'badge' } }],
  connectivityRules: [],
  canvas: {},
  sampleWorkflows: [],
});

const workflow = (): WorkflowDefinition<TestStep> => ({
  id: ROOT,
  name: 'Order flow',
  steps: [
    { id: 'receive', name: 'Receive order', rootStep: true, next: route({ approved: 'review' }) },
    { id: 'review', name: 'Review order', next: route({ done: 'ship' }) },
    { id: 'ship', name: 'Ship order' },
  ],
});

const design = (): WorkflowDesign => ({
  schemaVersion: 1,
  workflowPath: [ROOT],
  nodes: {},
  edges: {},
});

const registrations: readonly DesignerRegistration[] = Object.freeze([Object.freeze({
  hostId: 'story-9-5',
  routeId: ROOT,
  protocolVersion: 1,
  adapter: Object.freeze({ id: 'story-9-5-adapter', protocolVersion: 1, capabilities: Object.freeze([]) }),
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

/** A read-only facade that reports the playground's current design; any write is a boundary violation. */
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

const openSessions = async () => {
  const studio = playground.createPlaygroundProfileStudioSession<TestStep>({
    profile: profile(),
    workflow: workflow(),
    design: design(),
    registrations,
    initialFocus: { kind: 'theme' },
  });
  const composition = playground.createSampleWorkflowCompositionSession<TestStep>({
    profile: compileDesignerProfile(profile()),
    workflow: workflow(),
    design: design(),
    registrations,
  });
  expect((await studio.open()).ok).toBe(true);
  expect((await composition.open()).ok).toBe(true);
  const history = playground.createPlaygroundWorkspaceHistorySession<TestStep>({
    profileStudioSession: studio,
    compositionSession: composition,
    historyLimit: 100,
  });
  return { studio, composition, history };
};

const mounted: Array<() => void> = [];
let resizeObserverDescriptor: PropertyDescriptor | undefined;
let bboxDescriptor: PropertyDescriptor | undefined;

// jsdom has no layout: supply ResizeObserver and SVG text geometry only; the renderer stays real.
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
});

interface Mounted {
  readonly studio: playground.PlaygroundProfileStudioSession<TestStep>;
  readonly composition: playground.SampleWorkflowCompositionSession<TestStep>;
  readonly history: playground.PlaygroundWorkspaceHistorySession<TestStep>;
  readonly container: HTMLElement;
  readonly workspace: playground.PlaygroundWorkspaceMount<TestStep>;
  readonly writes: Readonly<Record<'applyDesign' | 'resetDesign' | 'relayout', ReturnType<typeof vi.fn>>>;
}

const mountComposer = async (
  initialDestination: playground.PlaygroundWorkspaceDestinationId = 'workflow-composer',
): Promise<Mounted> => {
  const sessions = await openSessions();
  const { designer, writes } = facadeFor(() => sessions.history.getView().snapshot.state.design);
  const container = document.createElement('main');
  document.body.append(container);
  const workspace = playground.mountPlaygroundWorkspace<TestStep>({
    container,
    studioSession: sessions.studio,
    compositionSession: sessions.composition,
    historySession: sessions.history,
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
  return { ...sessions, container, workspace, writes };
};

const authoringRegion = (container: HTMLElement): HTMLElement => {
  const region = Array.from(container.querySelectorAll<HTMLElement>('[role="region"]'))
    .find(element => element.getAttribute('aria-label') === 'Workflow authoring');
  expect(region, 'the composer publishes one Workflow authoring region').toBeDefined();
  return region!;
};

const button = (container: HTMLElement, label: string): HTMLButtonElement => {
  const found = Array.from(authoringRegion(container).querySelectorAll('button'))
    .find(candidate => candidate.textContent?.trim() === label);
  expect(found, `authoring button "${label}"`).toBeDefined();
  return found!;
};

const field = <T extends HTMLInputElement | HTMLSelectElement>(container: HTMLElement, label: string): T => {
  const found = authoringRegion(container).querySelector<T>(`input[aria-label="${label}"], select[aria-label="${label}"]`);
  expect(found, `authoring field "${label}"`).not.toBeNull();
  return found!;
};

const statusOf = (container: HTMLElement): HTMLElement => {
  const status = Array.from(authoringRegion(container).querySelectorAll<HTMLElement>('[role="status"]'))
    .find(element => element.getAttribute('aria-label') === 'Authoring status');
  expect(status, 'authoring outcomes are announced in a status').toBeDefined();
  return status!;
};

const stageText = (container: HTMLElement): string =>
  container.querySelector<HTMLElement>('[data-playground-renderer-stage]')?.textContent ?? '';

/** Keyboard path: focus the native control, then activate it, then wait for the command and the canvas. */
const press = async (mount: Mounted, label: string): Promise<void> => {
  const control = button(mount.container, label);
  expect(control.disabled, `"${label}" is enabled`).toBe(false);
  control.focus();
  expect(document.activeElement).toBe(control);
  control.click();
  await mount.workspace.settleAuthoring();
};

const type = (container: HTMLElement, label: string, value: string): void => {
  const input = field<HTMLInputElement | HTMLSelectElement>(container, label);
  input.focus();
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
};

const select = async (mount: Mounted, name: string): Promise<void> => press(mount, `Select ${name}`);

const depth = (mount: Mounted): number => mount.history.getView().undoDepth;
const state = (mount: Mounted) => mount.history.getView().snapshot.state;
const rootSteps = (mount: Mounted): readonly TestStep[] => state(mount).workflow.steps;
const stepOf = (mount: Mounted, id: string): TestStep | undefined => rootSteps(mount).find(step => step.id === id);
const nodeDesign = (mount: Mounted, path: readonly string[], id: string) =>
  Object.values(state(mount).design.nodes).find(node =>
    node.nodeId === id && JSON.stringify(node.workflowPath) === JSON.stringify(path));
const boundsOf = (mount: Mounted, id: string) => {
  const node = mount.history.getView().snapshot.scene.nodes.find(candidate =>
    (candidate.sourceStep as TestStep).id === id && JSON.stringify(candidate.workflowPath) === JSON.stringify([ROOT]));
  expect(node, `scene node ${id}`).toBeDefined();
  return node!.bounds;
};

describe('Story 9.5 — author a workflow design', () => {
  test('[P0] the Workflow Composer is implemented and is the only destination with authoring controls (AC-1)', async () => {
    const mount = await mountComposer('workbench');
    const composer = playground.PLAYGROUND_WORKSPACE_DESTINATIONS.find(destination => destination.id === 'workflow-composer');
    expect(composer?.availability).toBe('implemented');
    const regionFor = () => Array.from(mount.container.querySelectorAll<HTMLElement>('[role="region"]'))
      .find(element => element.getAttribute('aria-label') === 'Workflow authoring');
    expect(regionFor()?.hidden ?? true, 'Workbench stays the read canvas').toBe(true);
    mount.workspace.navigate('workflow-composer');
    expect(regionFor()?.hidden).toBe(false);
    const statement = Array.from(mount.container.querySelectorAll<HTMLElement>('[role="region"]'))
      .find(element => element.getAttribute('aria-label') === 'Workflow Composer status' && !element.hidden);
    expect(statement, 'the composer no longer says it is not yet implemented').toBeUndefined();
    expect(stageText(mount.container)).toContain('Review order');
  });

  test('[P0] adds, names, duplicates and deletes steps, each as one history entry shown on the canvas (AC-1)', async () => {
    const mount = await mountComposer();
    expect(depth(mount)).toBe(0);

    type(mount.container, 'Step name', 'Send invoice');
    await press(mount, 'Add step');
    expect(depth(mount)).toBe(1);
    expect(stepOf(mount, 'send-invoice')).toEqual({ id: 'send-invoice', name: 'Send invoice' });
    expect(stageText(mount.container)).toContain('Send invoice');
    expect(statusOf(mount.container).textContent).toContain('Send invoice');

    await select(mount, 'Send invoice');
    type(mount.container, 'Step name', 'Email invoice');
    await press(mount, 'Rename selected step');
    expect(depth(mount)).toBe(2);
    expect(stepOf(mount, 'send-invoice')?.name).toBe('Email invoice');
    expect(stageText(mount.container)).toContain('Email invoice');
    expect(stageText(mount.container)).not.toContain('Send invoice');

    await select(mount, 'Email invoice');
    await select(mount, 'Review order');
    await press(mount, 'Duplicate selected step');
    expect(depth(mount)).toBe(3);
    expect(stepOf(mount, 'review-copy')).toEqual({ id: 'review-copy', name: 'Review order (copy)' });
    expect(stageText(mount.container)).toContain('Review order (copy)');

    // Deleting a step that has an inbound and an outbound connection removes all of it in ONE entry.
    await press(mount, 'Delete selected step');
    expect(depth(mount)).toBe(4);
    expect(stepOf(mount, 'review')).toBeUndefined();
    expect(stepOf(mount, 'receive')?.next).toBeUndefined();
    expect(stepOf(mount, 'ship')).toBeDefined();
    expect(stageText(mount.container)).not.toContain('Review order (copy)Review order');
    expect(mount.history.getView().snapshot.scene.nodes.some(node => (node.sourceStep as TestStep).id === 'review')).toBe(false);
    expect(mount.history.getView().snapshot.state.selection.nodes).toEqual([]);

    await mount.history.undo();
    expect(stepOf(mount, 'review')?.next).toEqual(route({ done: 'ship' }));
    expect(stepOf(mount, 'receive')?.next).toEqual(route({ approved: 'review' }));
  });

  test('[P0] connects, reconnects and disconnects steps from labelled controls, one entry each (AC-1)', async () => {
    const mount = await mountComposer();
    await select(mount, 'Ship order');
    type(mount.container, 'Connection target', 'receive');
    await press(mount, 'Connect selected step');
    expect(depth(mount)).toBe(1);
    expect(stepOf(mount, 'ship')?.next).toEqual(route({ next: 'receive' }));
    expect(mount.history.getView().snapshot.scene.routes.length).toBe(3);

    type(mount.container, 'Reconnect next to', 'review');
    await press(mount, 'Reconnect next');
    expect(depth(mount)).toBe(2);
    expect(stepOf(mount, 'ship')?.next).toEqual(route({ next: 'review' }));

    await press(mount, 'Disconnect next');
    expect(depth(mount)).toBe(3);
    expect(stepOf(mount, 'ship')?.next).toBeUndefined();
    expect(mount.history.getView().snapshot.scene.routes.length).toBe(2);
  });

  test('[P0] nests and un-nests subworkflows as single entries, and the round trip restores the workflow bytes (AC-1)', async () => {
    const mount = await mountComposer();
    const original = JSON.stringify(state(mount).workflow);

    await select(mount, 'Review order');
    await select(mount, 'Ship order');
    type(mount.container, 'Subworkflow name', 'Fulfilment');
    await press(mount, 'Nest selected steps');
    expect(depth(mount)).toBe(1);
    const nested = state(mount).workflow;
    expect(nested.steps.map(step => step.id)).toEqual(['receive', 'fulfilment']);
    expect(stepOf(mount, 'fulfilment')).toMatchObject({ name: 'Fulfilment', subWorkflowId: 'fulfilment-flow' });
    expect(stepOf(mount, 'receive')?.next).toEqual(route({ approved: 'fulfilment' }));
    const child = nested.subWorkflows?.find(candidate => candidate.id === 'fulfilment-flow');
    expect(child?.name).toBe('Fulfilment');
    expect(child?.steps.map(step => step.id)).toEqual(['review', 'ship']);
    expect(child?.steps[0]).toMatchObject({ rootStep: true, next: route({ done: 'ship' }) });

    await select(mount, 'Fulfilment');
    await press(mount, 'Un-nest selected subworkflow');
    expect(depth(mount)).toBe(2);
    expect(JSON.stringify(state(mount).workflow)).toBe(original);

    // A partial nest moves the connection that leaves the group onto the owner, and un-nest gives it back.
    await select(mount, 'Review order');
    type(mount.container, 'Subworkflow name', 'Approval');
    await press(mount, 'Nest selected steps');
    expect(depth(mount)).toBe(3);
    expect(stepOf(mount, 'approval')?.next).toEqual(route({ done: 'ship' }));
    expect(stageText(mount.container)).toContain('Approval');
    await select(mount, 'Approval');
    await press(mount, 'Un-nest selected subworkflow');
    expect(JSON.stringify(state(mount).workflow)).toBe(original);
  });

  test('[P0] opens and leaves a nested level and authors inside it (AC-1)', async () => {
    const mount = await mountComposer();
    await select(mount, 'Review order');
    await select(mount, 'Ship order');
    type(mount.container, 'Subworkflow name', 'Fulfilment');
    await press(mount, 'Nest selected steps');
    await select(mount, 'Fulfilment');
    await press(mount, 'Open selected subworkflow');
    expect(mount.workspace.getView().activeWorkflowPath).toEqual([ROOT, 'fulfilment-flow']);
    type(mount.container, 'Step name', 'Pack box');
    await press(mount, 'Add step');
    const child = state(mount).workflow.subWorkflows?.find(candidate => candidate.id === 'fulfilment-flow');
    expect(child?.steps.map(step => step.id)).toEqual(['review', 'ship', 'pack-box']);
    await press(mount, 'Leave subworkflow');
    expect(mount.workspace.getView().activeWorkflowPath).toEqual([ROOT]);
  });

  test('[P0] moves, resizes and aligns nodes; align of three nodes is one entry (AC-1)', async () => {
    const mount = await mountComposer();
    await select(mount, 'Receive order');
    type(mount.container, 'X position', '300');
    type(mount.container, 'Y position', '240');
    await press(mount, 'Move selected step');
    expect(depth(mount)).toBe(1);
    expect(nodeDesign(mount, [ROOT], 'receive')?.position).toEqual({ x: 300, y: 240 });
    expect(boundsOf(mount, 'receive')).toMatchObject({ x: 300, y: 240 });

    await press(mount, 'Nudge right');
    expect(depth(mount)).toBe(2);
    expect(nodeDesign(mount, [ROOT], 'receive')?.position).toEqual({ x: 310, y: 240 });

    type(mount.container, 'Width', '260');
    type(mount.container, 'Height', '100');
    await press(mount, 'Resize selected step');
    expect(depth(mount)).toBe(3);
    expect(nodeDesign(mount, [ROOT], 'receive')?.size).toEqual({ width: 260, height: 100 });
    expect(boundsOf(mount, 'receive')).toMatchObject({ width: 260, height: 100 });

    await select(mount, 'Receive order');
    await select(mount, 'Ship order');
    type(mount.container, 'X position', '700');
    type(mount.container, 'Y position', '480');
    await press(mount, 'Move selected step');
    expect(depth(mount)).toBe(4);

    // Three steps on three rows: aligning their left edges is ONE moveNodes entry.
    await select(mount, 'Receive order');
    await select(mount, 'Review order');
    type(mount.container, 'Align edge', 'left');
    const before = ['receive', 'review', 'ship'].map(id => boundsOf(mount, id).x);
    await press(mount, 'Align selected steps');
    expect(depth(mount)).toBe(5);
    const lefts = ['receive', 'review', 'ship'].map(id => boundsOf(mount, id).x);
    expect(new Set(lefts).size).toBe(1);
    expect(lefts[0]).toBe(Math.min(...before));
    await mount.history.undo();
    expect(['receive', 'review', 'ship'].map(id => boundsOf(mount, id).x)).toEqual(before);
  });

  test('[P0] a node whose shape declares fixed sizing exposes no resize affordance (AC-2)', async () => {
    const mount = await mountComposer();
    await select(mount, 'Receive order');
    expect(field(mount.container, 'Width').hidden || field(mount.container, 'Width').closest('[hidden]') !== null).toBe(false);
    await select(mount, 'Receive order');

    await select(mount, 'Ship order');
    const resize = Array.from(authoringRegion(mount.container).querySelectorAll('button'))
      .find(candidate => candidate.textContent?.trim() === 'Resize selected step');
    expect(resize === undefined || resize.hidden || resize.closest('[hidden]') !== null,
      'no resize control is offered for a fixed shape').toBe(true);
    const reason = Array.from(authoringRegion(mount.container).querySelectorAll<HTMLElement>('[aria-label="Resize availability"]'))
      .find(element => !element.hidden);
    expect(reason?.textContent).toContain('fixed');

    const before = mount.history.getView().snapshot;
    const result = await mount.workspace.author({ kind: 'resize', nodeId: 'ship', size: { width: 300, height: 120 } });
    expect(result.ok).toBe(false);
    expect(mount.history.getView().snapshot).toBe(before);
    expect(depth(mount)).toBe(0);
  });

  test('[P0] pans, zooms and fits the viewport as single entries the renderer follows (AC-1)', async () => {
    const mount = await mountComposer();
    await press(mount, 'Zoom in');
    expect(depth(mount)).toBe(1);
    expect(state(mount).design.viewport?.scale).toBe(1.25);
    const transformed = () => Array.from(mount.container.querySelectorAll<HTMLElement>('[data-playground-renderer-stage] *'))
      .map(element => element.style.transform).find(transform => transform.includes('scale('));
    expect(transformed()).toContain('scale(1.25)');

    await press(mount, 'Pan right');
    expect(depth(mount)).toBe(2);
    const panned = state(mount).design.viewport!;
    await press(mount, 'Zoom out');
    expect(depth(mount)).toBe(3);
    expect(state(mount).design.viewport?.scale).toBe(1);
    expect(panned.x).not.toBe(0);

    await press(mount, 'Fit workflow');
    expect(depth(mount)).toBe(4);
    const fitted = state(mount).design.viewport!;
    const nodes = mount.history.getView().snapshot.scene.nodes;
    const minX = Math.min(...nodes.map(node => node.bounds.x));
    const maxX = Math.max(...nodes.map(node => node.bounds.x + node.bounds.width));
    expect(fitted.x).toBeLessThanOrEqual(minX);
    expect(fitted.x + fitted.width / fitted.scale).toBeGreaterThanOrEqual(maxX);
  });

  test('[P0] the same edit sequence replays to byte-identical WorkflowDesign and undo then redo restores identical bytes (AC-3)', async () => {
    const sequence: readonly playground.PlaygroundCanvasAuthoringCommand[] = [
      { kind: 'addStep', name: 'Send invoice' },
      { kind: 'move', nodeId: 'send-invoice', position: { x: 420, y: 260 } },
      { kind: 'resize', nodeId: 'send-invoice', size: { width: 240, height: 90 } },
      { kind: 'connect', sourceNodeId: 'ship', targetNodeId: 'send-invoice' },
      { kind: 'duplicateStep', nodeId: 'send-invoice' },
      { kind: 'move', nodeId: 'send-invoice-copy', position: { x: 700, y: 420 } },
      { kind: 'align', nodeIds: ['send-invoice', 'send-invoice-copy'], edge: 'left' },
      { kind: 'nest', nodeIds: ['send-invoice', 'send-invoice-copy'], name: 'Billing' },
      { kind: 'zoom', factor: 1.25 },
      { kind: 'pan', dx: 80, dy: -40 },
      { kind: 'fit' },
      { kind: 'renameStep', nodeId: 'billing', name: 'Invoicing' },
    ];
    const run = async () => {
      const mount = await mountComposer();
      const bytes: string[] = [JSON.stringify({ design: state(mount).design, workflow: state(mount).workflow })];
      for (const command of sequence) {
        const result = await mount.workspace.author(command);
        expect(result.ok, `${command.kind} succeeds`).toBe(true);
        bytes.push(JSON.stringify({ design: state(mount).design, workflow: state(mount).workflow }));
      }
      return { mount, bytes };
    };
    const first = await run();
    const second = await run();
    expect(second.bytes).toEqual(first.bytes);
    expect(depth(first.mount)).toBe(sequence.length);

    const { mount, bytes } = first;
    for (let index = sequence.length - 1; index >= 0; index -= 1) {
      expect((await mount.history.undo()).ok).toBe(true);
      expect(JSON.stringify({ design: state(mount).design, workflow: state(mount).workflow })).toBe(bytes[index]);
    }
    for (let index = 1; index <= sequence.length; index += 1) {
      expect((await mount.history.redo()).ok).toBe(true);
      expect(JSON.stringify({ design: state(mount).design, workflow: state(mount).workflow })).toBe(bytes[index]);
    }
  });

  test('[P0] a refused command changes nothing and says why (AC-1)', async () => {
    const mount = await mountComposer();
    const before = mount.history.getView().snapshot;

    type(mount.container, 'Step name', '   ');
    await press(mount, 'Add step');
    expect(statusOf(mount.container).textContent).toMatch(/could not/i);

    const deleteEntry = await mount.workspace.author({ kind: 'deleteStep', nodeId: 'receive' });
    expect(deleteEntry.ok).toBe(false);
    if (!deleteEntry.ok) expect(deleteEntry.diagnostics.length).toBeGreaterThan(0);

    const unknown = await mount.workspace.author({ kind: 'renameStep', nodeId: 'nope', name: 'Nope' });
    expect(unknown.ok).toBe(false);

    expect(mount.history.getView().snapshot).toBe(before);
    expect(depth(mount)).toBe(0);
    expect(statusOf(mount.container).textContent).toMatch(/could not/i);
  });

  test('[P1] duplicating a subworkflow owner copies its child; deleting the copy removes the child and its design (AC-1)', async () => {
    const mount = await mountComposer();
    expect((await mount.workspace.author({ kind: 'nest', nodeIds: ['review', 'ship'], name: 'Fulfilment' })).ok).toBe(true);
    mount.workspace.enterSubworkflow({ workflowPath: [ROOT], nodeId: 'fulfilment' });
    expect((await mount.workspace.author({ kind: 'move', nodeId: 'ship', position: { x: 400, y: 200 } })).ok).toBe(true);
    mount.workspace.leaveSubworkflow();

    expect((await mount.workspace.author({ kind: 'duplicateStep', nodeId: 'fulfilment' })).ok).toBe(true);
    expect(stepOf(mount, 'fulfilment-copy')).toMatchObject({ name: 'Fulfilment (copy)', subWorkflowId: 'fulfilment-flow-copy' });
    const copy = state(mount).workflow.subWorkflows?.find(child => child.id === 'fulfilment-flow-copy');
    expect(copy?.steps.map(step => step.id)).toEqual(['review', 'ship']);
    expect(nodeDesign(mount, [ROOT, 'fulfilment-flow-copy'], 'ship')?.position).toEqual({ x: 400, y: 200 });
    expect(nodeDesign(mount, [ROOT, 'fulfilment-flow'], 'ship')?.position).toEqual({ x: 400, y: 200 });

    const depthBefore = depth(mount);
    expect((await mount.workspace.author({ kind: 'deleteStep', nodeId: 'fulfilment-copy' })).ok).toBe(true);
    expect(depth(mount)).toBe(depthBefore + 1);
    expect(stepOf(mount, 'fulfilment-copy')).toBeUndefined();
    expect(state(mount).workflow.subWorkflows?.map(child => child.id)).toEqual(['fulfilment-flow']);
    expect(nodeDesign(mount, [ROOT, 'fulfilment-flow-copy'], 'ship')).toBeUndefined();
    expect(nodeDesign(mount, [ROOT, 'fulfilment-flow'], 'ship')?.position).toEqual({ x: 400, y: 200 });
  });

  test('[P1] a step whose connections are authored in the workflow source cannot be connected here, and says so (AC-1)', async () => {
    const mount = await mountComposer();
    const ship = stepOf(mount, 'ship')!;
    expect((await mount.history.applyWorkflow({
      kind: 'changeNode',
      workflowPath: [ROOT],
      nodeId: 'ship',
      step: { ...ship, next: 'receive' },
    })).ok).toBe(true);
    const before = mount.history.getView().snapshot;
    await select(mount, 'Ship order');
    const connect = button(mount.container, 'Connect selected step');
    expect(connect.getAttribute('aria-disabled')).toBe('true');
    expect(authoringRegion(mount.container).textContent).toContain('authored in its workflow source');
    connect.focus();
    connect.click();
    await mount.workspace.settleAuthoring();
    expect(statusOf(mount.container).textContent).toContain('not available');
    const result = await mount.workspace.author({ kind: 'connect', sourceNodeId: 'ship', targetNodeId: 'review' });
    expect(result.ok).toBe(false);
    expect(statusOf(mount.container).textContent).toContain('authored in its workflow source');
    expect(mount.history.getView().snapshot.state.workflow).toBe(before.state.workflow);
  });

  test('[P1] every affordance is a labelled native control, focus survives re-render, outcomes are announced (AC-4)', async () => {
    const mount = await mountComposer();
    await select(mount, 'Review order');
    const region = authoringRegion(mount.container);
    const controls = Array.from(region.querySelectorAll<HTMLElement>('button, input, select'));
    expect(controls.length).toBeGreaterThan(20);
    for (const control of controls) {
      const name = control.getAttribute('aria-label') ?? control.textContent?.trim() ?? '';
      expect(name.length, `${control.outerHTML.slice(0, 80)} has an accessible name`).toBeGreaterThan(0);
      expect(control.tabIndex, `${name} is in the tab order`).toBeGreaterThanOrEqual(0);
    }
    expect(region.querySelectorAll('[onclick], div[role="button"], span[role="button"]').length).toBe(0);

    // The step-list button the user activated is the same, still-focused element after the re-render.
    const toggle = button(mount.container, 'Select Ship order');
    toggle.focus();
    toggle.click();
    await mount.workspace.settleAuthoring();
    expect(button(mount.container, 'Select Ship order')).toBe(toggle);
    expect(document.activeElement).toBe(toggle);
    expect(toggle.getAttribute('aria-pressed')).toBe('true');

    const status = statusOf(mount.container);
    expect(status.getAttribute('aria-live')).toBe('polite');
    await press(mount, 'Zoom in');
    expect(status.textContent).toMatch(/zoom/i);
  });

  test('[P0] an authored design lands only in playground state and the exported workflow; nothing is written elsewhere (AC-5)', async () => {
    const mount = await mountComposer();
    const fetchSpy = vi.fn(async () => new Response(''));
    vi.stubGlobal('fetch', fetchSpy);
    const storageBefore = JSON.stringify({ ...localStorage });

    type(mount.container, 'Step name', 'Archive');
    await press(mount, 'Add step');
    await select(mount, 'Archive');
    type(mount.container, 'X position', '50');
    type(mount.container, 'Y position', '60');
    await press(mount, 'Move selected step');

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(mount.writes.applyDesign).not.toHaveBeenCalled();
    expect(mount.writes.resetDesign).not.toHaveBeenCalled();
    expect(mount.writes.relayout).not.toHaveBeenCalled();
    expect(JSON.stringify({ ...localStorage })).toBe(storageBefore);
    expect(mount.composition.exportWorkflow().steps.map(step => step.id)).toContain('archive');
    expect(nodeDesign(mount, [ROOT], 'archive')?.position).toEqual({ x: 50, y: 60 });
    vi.unstubAllGlobals();
  });
});

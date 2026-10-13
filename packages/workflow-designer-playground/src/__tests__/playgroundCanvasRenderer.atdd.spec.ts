// @vitest-environment jsdom
/// <reference lib="dom" />
/**
 * Story 9.4 — mount a live renderer on the playground canvas.
 *
 * Proved at the DOM through the public workspace: real sessions (studio, composition, history), real
 * renderer adapters (vanilla, React, Vue) and the canvas region a user actually looks at.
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
  type WorkflowNavigationSelection,
  type WorkflowStep,
} from '@beehexa/workflow-designer-core';
import * as playground from '../index.js';

type Row = Readonly<Record<string, unknown>>;

interface TestStep extends WorkflowStep {
  readonly id: string;
  readonly name: string;
  readonly rootStep?: boolean;
  readonly next?: string;
}

const profile = (): Row => ({
  schemaVersion: 1,
  metadata: { id: 'story-9-4', name: 'Live canvas' },
  activeThemeId: 'light',
  themes: {},
  tokens: {},
  shapes: {
    default: { geometry: 'rectangle', sizing: { mode: 'fixed', width: 220, height: 80 } },
    unknown: { geometry: 'rectangle', sizing: { mode: 'fixed', width: 220, height: 80 } },
  },
  nodeRules: [],
  connectivityRules: [],
  canvas: {},
  sampleWorkflows: [],
});

const workflow = (): WorkflowDefinition<TestStep> => ({
  id: 'live-canvas',
  name: 'Live canvas',
  steps: [
    { id: 'receive', name: 'Receive order', rootStep: true, next: 'review' },
    { id: 'review', name: 'Review order', next: 'ship' },
    { id: 'ship', name: 'Ship order' },
  ],
});

const design = (): WorkflowDesign => ({
  schemaVersion: 1,
  workflowPath: ['live-canvas'],
  nodes: {},
  edges: {},
  viewport: { x: 0, y: 0, width: 1_280, height: 720, scale: 1 },
});

const registrations: readonly DesignerRegistration[] = Object.freeze([Object.freeze({
  hostId: 'story-9-4',
  routeId: 'live-canvas',
  protocolVersion: 1,
  adapter: Object.freeze({ id: 'story-9-4-adapter', protocolVersion: 1, capabilities: Object.freeze([]) }),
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
const designer = {
  getCurrentDesign: () => design(),
  applyDesign: vi.fn(),
  resetDesign: vi.fn(),
  relayout: vi.fn(),
  focus: vi.fn(),
  navigate: vi.fn(),
  getInteractionAvailability: () => availability,
  dispose: vi.fn(),
} as unknown as WorkflowDesignerFacade;

const realAdapters = (): Readonly<{
  vanilla: playground.PlaygroundRendererAdapter<TestStep>;
  react: playground.PlaygroundRendererAdapter<TestStep>;
  vue: playground.PlaygroundRendererAdapter<TestStep>;
}> => ({
  vanilla: playground.createVanillaPlaygroundRendererAdapter<TestStep>({ designer, handlers }),
  react: playground.createReactPlaygroundRendererAdapter<TestStep>({ designer, handlers }),
  vue: playground.createVuePlaygroundRendererAdapter<TestStep>({ props: { designer, handlers } }),
});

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
    historyLimit: 4,
  });
  return { studio, composition, history };
};

const mounted: Array<() => void> = [];
let resizeObserverDescriptor: PropertyDescriptor | undefined;
let bboxDescriptor: PropertyDescriptor | undefined;

// jsdom has no layout: supply ResizeObserver and SVG text geometry only; every renderer stays real.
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
  if (resizeObserverDescriptor === undefined) {
    Reflect.deleteProperty(globalThis, 'ResizeObserver');
  } else {
    Object.defineProperty(globalThis, 'ResizeObserver', resizeObserverDescriptor);
  }
  if (bboxDescriptor === undefined) Reflect.deleteProperty(SVGElement.prototype, 'getBBox');
  else Object.defineProperty(SVGElement.prototype, 'getBBox', bboxDescriptor);
});

const mountWorkspace = async (
  renderers: playground.PlaygroundWorkspaceRendererOptions<TestStep>,
  initialDestination?: playground.PlaygroundWorkspaceDestinationId,
) => {
  const sessions = await openSessions();
  const container = document.createElement('main');
  document.body.append(container);
  const workspace = playground.mountPlaygroundWorkspace<TestStep>({
    container,
    studioSession: sessions.studio,
    compositionSession: sessions.composition,
    historySession: sessions.history,
    renderers,
    ...(initialDestination === undefined ? {} : { initialDestination }),
    initialViewportWidth: 1_280,
  });
  mounted.push(() => {
    workspace.dispose();
    container.remove();
  });
  return { ...sessions, container, workspace };
};

const canvasOf = (container: HTMLElement): HTMLElement => {
  const canvas = Array.from(container.querySelectorAll<HTMLElement>('[role="region"]'))
    .find(element => element.getAttribute('aria-label') === 'Workflow canvas');
  expect(canvas, 'the workspace publishes one Workflow canvas region').toBeDefined();
  return canvas!;
};

const stageOf = (container: HTMLElement): HTMLElement => {
  const stage = canvasOf(container).querySelector<HTMLElement>('[data-playground-renderer-stage]');
  expect(stage, 'the canvas region owns a renderer stage').not.toBeNull();
  return stage!;
};

const rendererStatusOf = (container: HTMLElement): string => {
  const status = Array.from(canvasOf(container).querySelectorAll<HTMLElement>('[role="status"]'))
    .find(element => element.getAttribute('aria-label') === 'Renderer status');
  expect(status, 'the canvas states which renderer is showing').toBeDefined();
  return status!.textContent ?? '';
};

const rendererButton = (container: HTMLElement, label: string): HTMLButtonElement => {
  const group = Array.from(container.querySelectorAll<HTMLElement>('[role="group"]'))
    .find(element => element.getAttribute('aria-label') === 'Renderer');
  expect(group, 'the toolbar offers a labelled renderer group').toBeDefined();
  const button = Array.from(group!.querySelectorAll('button'))
    .find(candidate => candidate.textContent?.trim() === label);
  expect(button, `renderer button ${label}`).toBeDefined();
  return button!;
};

const selectionOf = (nodeId: string): WorkflowNavigationSelection => {
  const identity = { kind: 'node' as const, workflowPath: ['live-canvas'], id: nodeId };
  return { nodes: [identity], routes: [], focus: identity };
};

const MOUNT_FAILED = 'DESIGNER_PLAYGROUND_RENDERER_MOUNT_FAILED';

/** Waits for every queued renderer transaction, after asserting the canvas owns a renderer stage at all. */
const settled = async (
  container: HTMLElement,
  workspace: playground.PlaygroundWorkspaceMount<TestStep>,
): Promise<playground.PlaygroundWorkspaceView<TestStep>> => {
  stageOf(container);
  return await workspace.settleRenderer();
};

describe('Story 9.4 — mount a live renderer on the playground canvas', () => {
  test('[P0] mounts the selected renderer into the canvas and re-renders every committed edit (AC-1)', async () => {
    // Given an open profile and workflow, mounted with the vanilla renderer selected.
    const { container, workspace, history } = await mountWorkspace({
      adapters: realAdapters(),
      initialMode: 'vanilla',
    });

    // When the renderer settles.
    let view = await settled(container, workspace);

    // Then the canvas shows the resolved scene in the selected renderer.
    expect(view.renderer).toMatchObject({ requestedMode: 'vanilla', activeMode: 'vanilla', status: 'mounted', diagnostic: null });
    const stage = stageOf(container);
    expect(stage.textContent).toContain('Receive order');
    expect(stage.textContent).toContain('Review order');
    expect(stage.textContent).toContain('Ship order');
    expect(rendererStatusOf(container)).toContain('Vanilla');
    expect(rendererButton(container, 'Vanilla').getAttribute('aria-pressed')).toBe('true');

    // And a committed workflow edit reaches the mounted renderer.
    const added = await history.applyWorkflow({
      kind: 'addNode',
      workflowPath: ['live-canvas'],
      step: { id: 'invoice', name: 'Send invoice' },
    });
    expect(added.ok).toBe(true);
    view = await settled(container, workspace);
    expect(view.snapshot).toBe(history.getView().snapshot);
    expect(stageOf(container).textContent).toContain('Send invoice');
    expect(view.renderer.status).toBe('mounted');
  });

  test('[P0] switching renderer mode remounts without losing profile, workflow, selection or diagnostics (AC-1)', async () => {
    const { container, workspace, history } = await mountWorkspace({
      adapters: realAdapters(),
      initialMode: 'vanilla',
    });
    await settled(container, workspace);
    history.setSelection(selectionOf('review'));
    const before = await settled(container, workspace);
    expect(before.snapshot.state.selection.focus).toEqual(selectionOf('review').focus);

    // When the user switches to React from the keyboard-operable toolbar button.
    const reactButton = rendererButton(container, 'React');
    reactButton.focus();
    reactButton.click();
    let view = await settled(container, workspace);

    // Then React owns the canvas and nothing canonical moved.
    expect(view.renderer).toMatchObject({ requestedMode: 'react', activeMode: 'react', status: 'mounted' });
    expect(stageOf(container).querySelector('.react-flow')).not.toBeNull();
    expect(rendererButton(container, 'React').getAttribute('aria-pressed')).toBe('true');
    expect(rendererButton(container, 'Vanilla').getAttribute('aria-pressed')).toBe('false');
    expect(rendererStatusOf(container)).toContain('React');
    expect(view.snapshot).toBe(before.snapshot);
    expect(view.snapshot.state.profile).toBe(before.snapshot.state.profile);
    expect(view.snapshot.state.workflow).toBe(before.snapshot.state.workflow);
    expect(view.snapshot.state.selection).toBe(before.snapshot.state.selection);
    expect(view.diagnostics).toBe(before.diagnostics);

    // And Vue, then back to vanilla, through the programmatic seam.
    view = await workspace.setRendererMode('vue');
    expect(view.renderer).toMatchObject({ activeMode: 'vue', status: 'mounted' });
    expect(stageOf(container).querySelector('.vue-flow')).not.toBeNull();
    view = await workspace.setRendererMode('vanilla');
    expect(view.renderer.activeMode).toBe('vanilla');
    expect(stageOf(container).textContent).toContain('Review order');
    expect(stageOf(container).querySelector('.react-flow, .vue-flow')).toBeNull();
    expect(view.snapshot).toBe(before.snapshot);
    expect(view.diagnostics).toBe(before.diagnostics);
  });

  test('[P1] a renderer that fails to mount keeps the previous one on the canvas and says why (AC-1)', async () => {
    const adapters = realAdapters();
    const { container, workspace } = await mountWorkspace({
      adapters: {
        vanilla: adapters.vanilla,
        react: { mode: 'react', mount: () => { throw new Error('React renderer exploded'); } },
      },
      initialMode: 'vanilla',
    });
    const before = await settled(container, workspace);

    const view = await workspace.setRendererMode('react');

    expect(view.renderer).toMatchObject({ requestedMode: 'react', activeMode: 'vanilla', status: 'failed' });
    expect(view.renderer.diagnostic?.code).toBe(MOUNT_FAILED);
    expect(stageOf(container).textContent).toContain('Receive order');
    expect(rendererStatusOf(container)).toContain('could not be mounted');
    expect(rendererStatusOf(container)).toContain(MOUNT_FAILED);
    expect(view.snapshot).toBe(before.snapshot);
    expect(view.diagnostics).toBe(before.diagnostics);
  });

  test('[P1] a re-render that fails keeps the last rendered scene and states that it is stale (AC-1)', async () => {
    const real = realAdapters().vanilla;
    let mounts = 0;
    const { container, workspace, history } = await mountWorkspace({
      adapters: {
        vanilla: {
          mode: 'vanilla',
          mount: input => {
            mounts += 1;
            if (mounts > 1) throw new Error('Vanilla renderer exploded on re-render');
            return real.mount(input);
          },
        },
      },
      initialMode: 'vanilla',
    });
    await settled(container, workspace);

    expect((await history.applyWorkflow({
      kind: 'addNode',
      workflowPath: ['live-canvas'],
      step: { id: 'invoice', name: 'Send invoice' },
    })).ok).toBe(true);
    const view = await settled(container, workspace);

    expect(view.renderer).toMatchObject({ requestedMode: 'vanilla', activeMode: 'vanilla', status: 'failed' });
    expect(view.renderer.diagnostic?.code).toBe(MOUNT_FAILED);
    expect(view.snapshot).toBe(history.getView().snapshot);
    expect(stageOf(container).textContent).toContain('Receive order');
    expect(stageOf(container).textContent).not.toContain('Send invoice');
    expect(rendererStatusOf(container)).toContain(MOUNT_FAILED);
    expect(rendererStatusOf(container)).toContain('still shows the last workflow it rendered');
  });

  test('[P1] offers only the registered renderer modes and refuses programming errors before touching the DOM (AC-1)', async () => {
    const adapters = realAdapters();
    const { container, workspace } = await mountWorkspace({
      adapters: { vanilla: adapters.vanilla },
      initialMode: 'vanilla',
    });
    const view = await settled(container, workspace);
    expect(view.renderer.modes).toEqual(['vanilla']);
    const group = Array.from(container.querySelectorAll<HTMLElement>('[role="group"]'))
      .find(element => element.getAttribute('aria-label') === 'Renderer');
    expect(Array.from(group?.querySelectorAll('button') ?? [], button => button.textContent?.trim()))
      .toEqual(['Vanilla']);
    await expect(workspace.setRendererMode('vue')).rejects.toThrow(TypeError);

    const sessions = await openSessions();
    const host = document.createElement('main');
    expect(() => playground.mountPlaygroundWorkspace<TestStep>({
      container: host,
      studioSession: sessions.studio,
      compositionSession: sessions.composition,
      historySession: sessions.history,
      renderers: { adapters: { vanilla: adapters.vanilla }, initialMode: 'react' },
      initialViewportWidth: 1_280,
    })).toThrow(TypeError);
    expect(() => playground.mountPlaygroundWorkspace<TestStep>({
      container: host,
      studioSession: sessions.studio,
      compositionSession: sessions.composition,
      historySession: sessions.history,
      renderers: { adapters: {}, initialMode: 'vanilla' },
      initialViewportWidth: 1_280,
    })).toThrow(TypeError);
    expect(host.childElementCount).toBe(0);
  });

  test('[P0] every destination shows its editor or a labelled not-yet-implemented statement, never an empty label (AC-3)', async () => {
    const { container, workspace } = await mountWorkspace({
      adapters: realAdapters(),
      initialMode: 'vanilla',
    }, 'workbench');
    const statementFor = (label: string): HTMLElement | undefined =>
      Array.from(container.querySelectorAll<HTMLElement>('[role="region"]'))
        .find(element => element.getAttribute('aria-label') === `${label} status` && !element.hidden);

    for (const destination of playground.PLAYGROUND_WORKSPACE_DESTINATIONS) {
      const button = Array.from(container.querySelectorAll<HTMLButtonElement>('nav button'))
        .find(candidate => candidate.textContent?.trim() === destination.label);
      expect(button, `destination button ${destination.label}`).toBeDefined();
      button!.click();
      expect(workspace.getView().destination).toBe(destination.id);
      const statement = statementFor(destination.label);
      if (destination.availability === 'implemented') {
        expect(statement, `${destination.label} has an editor, so no statement`).toBeUndefined();
        await settled(container, workspace);
        expect(stageOf(container).textContent).toContain('Receive order');
      } else {
        expect(destination.availability).toBe('not-yet-implemented');
        expect(statement, `${destination.label} must state that it is not yet implemented`).toBeDefined();
        expect(statement!.textContent).toContain(`${destination.label} is not yet implemented`);
      }
    }
  });
});

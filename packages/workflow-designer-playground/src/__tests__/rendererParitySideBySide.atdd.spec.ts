// @vitest-environment jsdom
/// <reference lib="dom" />

import {
  compileDesignerProfile,
  defineWorkflowInteractionHandlers,
  resolveBuiltInDesignerTheme,
  type CompiledDesignerProfile,
  type DesignerDiagnostic,
  type ViewportDesign,
  type WorkflowDefinition,
  type WorkflowDesign,
  type WorkflowNavigationSelection,
  type WorkflowDesignerFacade,
  type WorkflowRendererScene,
  type WorkflowStep,
} from '@beehexa/workflow-designer-core';
import { describe, expect, test, vi, type Mock } from 'vitest';
import * as playground from '../index.js';
import { hexasyncSourceAdapter } from './hexasyncSourceAdapter.fixture.js';

type RendererMode = 'vue' | 'react' | 'vanilla';
type ParityModes =
  | readonly [RendererMode, RendererMode]
  | readonly [RendererMode, RendererMode, RendererMode];

type CanonicalState<TStep extends WorkflowStep = WorkflowStep> = Readonly<{
  profile: CompiledDesignerProfile;
  workflow: WorkflowDefinition<TStep>;
  design: WorkflowDesign;
  selection: WorkflowNavigationSelection;
  viewportTarget: ViewportDesign | null;
  diagnostics: readonly DesignerDiagnostic[];
}>;

type ResolvedSnapshot<TStep extends WorkflowStep = WorkflowStep> = Readonly<{
  state: CanonicalState<TStep>;
  scene: WorkflowRendererScene<TStep>;
}>;

type Dimensions = Readonly<{ width: number; height: number }>;
type VisualEnvironment = Readonly<{
  colorScheme: 'light' | 'dark';
  reducedMotion: boolean;
  deviceScaleFactor: number;
  locale: string;
  timeZone: string;
  fontFamily: string;
  clock: string;
  animations: 'disabled';
}>;

type ParityPane = Readonly<{
  mode: RendererMode;
  state: CanonicalState;
  scene: WorkflowRendererScene;
  dimensions: Dimensions;
  environment: VisualEnvironment;
}>;

type ParityView = Readonly<{
  snapshot: ResolvedSnapshot;
  dimensions: Dimensions;
  environment: VisualEnvironment;
  panes: readonly ParityPane[];
}>;

type TransitionResult =
  | Readonly<{ ok: true; view: ParityView }>
  | Readonly<{
      ok: false;
      failedMode: RendererMode;
      view: ParityView | null;
      diagnostic: DesignerDiagnostic;
    }>;

type ParityMountInput = ResolvedSnapshot & Readonly<{
  mode: RendererMode;
  container: Element;
  dimensions: Dimensions;
  environment: VisualEnvironment;
  updateSharedSnapshot: (snapshot: ResolvedSnapshot) => Promise<TransitionResult>;
}>;

type MountHandle = Readonly<{ dispose: () => void }>;
type ParityAdapter = Readonly<{
  mode: RendererMode;
  mount: (input: ParityMountInput) => MountHandle | Promise<MountHandle>;
}>;

type ParitySession = Readonly<{
  open: () => Promise<TransitionResult>;
  getView: () => ParityView | null;
  updateSharedSnapshot: (snapshot: ResolvedSnapshot) => Promise<TransitionResult>;
  dispose: () => void;
}>;

type CreateParitySession = (options: Readonly<{
  container: Element;
  modes: ParityModes;
  snapshot: ResolvedSnapshot;
  dimensions: Dimensions;
  environment: VisualEnvironment;
  adapters: Readonly<Record<RendererMode, ParityAdapter>>;
}>) => ParitySession;

type Comparable =
  | null
  | boolean
  | number
  | string
  | readonly Comparable[]
  | Readonly<{ readonly [key: string]: Comparable }>;

type CorpusCase = Readonly<{
  fixtureId: string;
  expected: Comparable;
  renderers: Readonly<Partial<Record<RendererMode, Comparable>>>;
}>;

type Mismatch = Readonly<{
  id: string;
  fixtureId: string;
  renderer: RendererMode;
  path: string;
  expectedFingerprint: string;
  actualFingerprint: string;
}>;

type CompareParityCorpus = (corpus: readonly CorpusCase[]) => readonly Mismatch[];

const profile = (): CompiledDesignerProfile => compileDesignerProfile({
  schemaVersion: 1,
  metadata: { id: 'story-2-2', name: 'Renderer parity' },
  activeThemeId: 'light',
  themes: {},
  tokens: {},
  shapes: {},
  nodeRules: [],
  connectivityRules: [],
  canvas: {},
  sampleWorkflows: [],
});

const snapshot = async (): Promise<ResolvedSnapshot> => {
  const result = await playground.runWorkflowFixture('nested-workflows', {
    theme: resolveBuiltInDesignerTheme('light'),
    sourceAdapter: hexasyncSourceAdapter,
  });
  const state = Object.freeze({
    profile: profile(),
    workflow: result.workflow,
    design: result.design,
    selection: result.scene.selection,
    viewportTarget: result.design.viewport ?? null,
    diagnostics: result.scene.diagnostics,
  });
  return Object.freeze({ state, scene: result.scene });
};

const nextSnapshot = (current: ResolvedSnapshot): ResolvedSnapshot => {
  const selection = Object.freeze({
    ...current.state.selection,
    node: Object.freeze({ workflowPath: current.scene.workflowPath, id: 'story-2-2-selection' }),
  }) as unknown as WorkflowNavigationSelection;
  const viewportTarget = Object.freeze({
    ...(current.state.viewportTarget ?? {}),
    x: 144,
    y: 96,
    zoom: 1.25,
  }) as unknown as ViewportDesign;
  const state = Object.freeze({ ...current.state, selection, viewportTarget });
  const scene = Object.freeze({ ...current.scene, selection });
  return Object.freeze({ state, scene });
};

const adapters = (seen: ParityMountInput[]): Readonly<Record<RendererMode, ParityAdapter>> =>
  Object.fromEntries((['vue', 'react', 'vanilla'] as const).map(mode => [
    mode,
    Object.freeze({
      mode,
      mount: (input: ParityMountInput) => {
        seen.push(input);
        const output = input.container.ownerDocument.createElement('section');
        output.dataset.rendererMode = mode;
        output.textContent = `${mode} parity output`;
        input.container.append(output);
        return Object.freeze({ dispose: vi.fn() });
      },
    }),
  ])) as unknown as Readonly<Record<RendererMode, ParityAdapter>>;

describe('Story 2.2 — synchronized side-by-side renderer parity', () => {
  test('[P0] opens two or three panes on one exact snapshot and updates every pane from one shared transition (AC-1, AC-2)', async () => {
    const candidate = (playground as Readonly<Record<string, unknown>>).createPlaygroundParitySession;
    expect(candidate, 'Story 2.2 public parity session factory').toBeTypeOf('function');
    const createParitySession = candidate as CreateParitySession;

    const initial = await snapshot();
    const updated = nextSnapshot(initial);
    const dimensions = Object.freeze({ width: 720, height: 480 });
    const environment = Object.freeze({
      colorScheme: 'light' as const,
      reducedMotion: true,
      deviceScaleFactor: 1,
      locale: 'en-US',
      timeZone: 'UTC',
      fontFamily: 'Inter',
      clock: '2026-09-27T00:00:00.000Z',
      animations: 'disabled' as const,
    });
    const host = document.createElement('main');
    const seen: ParityMountInput[] = [];
    const session = createParitySession({
      container: host,
      modes: ['vue', 'react', 'vanilla'],
      snapshot: initial,
      dimensions,
      environment,
      adapters: adapters(seen),
    });

    const opened = await session.open();
    expect(opened.ok).toBe(true);
    expect(session.getView()?.panes.map(pane => pane.mode)).toEqual(['vue', 'react', 'vanilla']);
    expect(host.querySelectorAll('[data-renderer-mode]')).toHaveLength(3);
    const shell = host.querySelector<HTMLElement>('[data-playground-parity="true"]');
    expect(shell).not.toBeNull();
    expect(shell?.style.width).toBe('2160px');
    expect(shell?.style.height).toBe('480px');
    expect(shell?.style.colorScheme).toBe('light');
    expect(shell?.style.fontFamily).toBe('Inter');
    expect(shell?.dataset.timeZone).toBe('UTC');
    expect(
      Array.from(host.querySelectorAll<HTMLElement>('[data-playground-parity-pane]'))
        .map(pane => [pane.dataset.playgroundParityPane, pane.style.width, pane.style.height]),
    ).toEqual([
      ['vue', '720px', '480px'],
      ['react', '720px', '480px'],
      ['vanilla', '720px', '480px'],
    ]);
    expect(seen).toHaveLength(3);
    for (const input of seen) {
      expect(input.state).toBe(initial.state);
      expect(input.scene).toBe(initial.scene);
      expect(input.state.selection).toBe(initial.scene.selection);
      expect(input.state.viewportTarget).toBe(initial.state.viewportTarget);
      expect(input.dimensions).toBe(dimensions);
      expect(input.environment).toBe(environment);
    }

    const transition = await seen[1]!.updateSharedSnapshot(updated);
    expect(transition.ok).toBe(true);
    expect(session.getView()?.snapshot).toBe(updated);
    expect(seen).toHaveLength(6);
    for (const input of seen.slice(3)) {
      expect(input.state).toBe(updated.state);
      expect(input.scene).toBe(updated.scene);
      expect(input.state.selection).toBe(updated.scene.selection);
      expect(input.state.viewportTarget).toBe(updated.state.viewportTarget);
      expect(input.dimensions).toBe(dimensions);
      expect(input.environment).toBe(environment);
    }
    expect(initial.state.selection).not.toBe(updated.state.selection);
    expect(initial.state.viewportTarget).not.toBe(updated.state.viewportTarget);
    await expect(seen[0]!.updateSharedSnapshot(initial)).rejects.toThrow(/not active/);

    const twoPaneSeen: ParityMountInput[] = [];
    const twoPaneSession = createParitySession({
      container: document.createElement('main'),
      modes: ['react', 'vanilla'],
      snapshot: initial,
      dimensions,
      environment,
      adapters: adapters(twoPaneSeen),
    });
    await expect(twoPaneSession.open()).resolves.toMatchObject({ ok: true });
    expect(twoPaneSession.getView()?.panes.map(pane => pane.mode)).toEqual(['react', 'vanilla']);
    expect(twoPaneSeen.map(input => input.mode)).toEqual(['react', 'vanilla']);

    twoPaneSession.dispose();
    session.dispose();
  });

  test('[P0] reports deterministic fixture-and-renderer mismatches without changing renderer outputs (AC-3)', () => {
    const candidate = (playground as Readonly<Record<string, unknown>>).comparePlaygroundParityCorpus;
    expect(candidate, 'Story 2.2 public parity-corpus comparator').toBeTypeOf('function');
    const compareParityCorpus = candidate as CompareParityCorpus;

    const fixtureZExpected = Object.freeze({ label: 'approved' });
    const fixtureZReact = Object.freeze({ label: 'drifted' });
    const fixtureAExpected = Object.freeze({ node: Object.freeze({ x: 40, y: 24 }) });
    const fixtureAVue = Object.freeze({ node: Object.freeze({ x: 41, y: 24 }) });
    const corpus = Object.freeze([
      Object.freeze({
        fixtureId: 'fixture-z',
        expected: fixtureZExpected,
        renderers: Object.freeze({
          vue: fixtureZExpected,
          react: fixtureZReact,
          vanilla: fixtureZExpected,
        }),
      }),
      Object.freeze({
        fixtureId: 'fixture-a',
        expected: fixtureAExpected,
        renderers: Object.freeze({
          vue: fixtureAVue,
          react: fixtureAExpected,
          vanilla: fixtureAExpected,
        }),
      }),
    ]) satisfies readonly CorpusCase[];
    const bytesBefore = JSON.stringify(corpus);

    const first = compareParityCorpus(corpus);
    const second = compareParityCorpus(corpus);

    expect(first.map(({ fixtureId, renderer, path }) => ({ fixtureId, renderer, path }))).toEqual([
      { fixtureId: 'fixture-a', renderer: 'vue', path: '$["node"]["x"]' },
      { fixtureId: 'fixture-z', renderer: 'react', path: '$["label"]' },
    ]);
    expect(second).toEqual(first);
    expect(first.map(mismatch => mismatch.id)).toEqual(second.map(mismatch => mismatch.id));
    expect(first.map(mismatch => mismatch.expectedFingerprint)).toEqual(
      second.map(mismatch => mismatch.expectedFingerprint),
    );
    expect(first.map(mismatch => mismatch.actualFingerprint)).toEqual(
      second.map(mismatch => mismatch.actualFingerprint),
    );
    expect(Object.isFrozen(first)).toBe(true);
    expect(first.every(mismatch => Object.isFrozen(mismatch))).toBe(true);
    for (const mismatch of first) {
      expect(mismatch.expectedFingerprint).toMatch(/^[0-9a-f]+$/);
      expect(mismatch.actualFingerprint).toMatch(/^[0-9a-f]+$/);
    }
    const sameIdentityDifferentValues = compareParityCorpus([{
      fixtureId: 'fixture-a',
      expected: { node: { x: 99 } },
      renderers: { vue: { node: { x: 100 } } },
    }]);
    expect(sameIdentityDifferentValues[0]?.id).toBe(first[0]?.id);
    expect(sameIdentityDifferentValues[0]?.expectedFingerprint).not.toBe(
      first[0]?.expectedFingerprint,
    );

    expect(corpus[0]!.expected).toBe(fixtureZExpected);
    expect(corpus[0]!.renderers.react).toBe(fixtureZReact);
    expect(corpus[1]!.expected).toBe(fixtureAExpected);
    expect(corpus[1]!.renderers.vue).toBe(fixtureAVue);
    expect(JSON.stringify(corpus)).toBe(bytesBefore);
  });

  test('rejects invalid parity sessions before mounting any pane', async () => {
    const createParitySession = playground.createPlaygroundParitySession as unknown as CreateParitySession;
    const initial = await snapshot();
    const dimensions = Object.freeze({ width: 720, height: 480 });
    const environment = Object.freeze({
      colorScheme: 'dark' as const,
      reducedMotion: false,
      deviceScaleFactor: 1.25,
      locale: 'en-US',
      timeZone: 'UTC',
      fontFamily: 'Inter',
      clock: '2026-09-27T00:00:00.000Z',
      animations: 'disabled' as const,
    });
    const mount = vi.fn(() => Object.freeze({ dispose: vi.fn() }));
    const registered = Object.fromEntries((['vue', 'react', 'vanilla'] as const).map(mode => [
      mode,
      Object.freeze({ mode, mount }),
    ])) as unknown as Readonly<Record<RendererMode, ParityAdapter>>;
    const options = {
      container: document.createElement('main'),
      modes: ['vue', 'react'] as ParityModes,
      snapshot: initial,
      dimensions,
      environment,
      adapters: registered,
    };

    expect(() => createParitySession({
      ...options,
      modes: ['vue'] as unknown as ParityModes,
    })).toThrow(/exactly two or three/);
    expect(() => createParitySession({
      ...options,
      modes: ['vue', 'vue'] as unknown as ParityModes,
    })).toThrow(/distinct registered renderer modes/);
    expect(() => createParitySession({
      ...options,
      dimensions: Object.freeze({ width: 0, height: 480 }),
    })).toThrow(/finite positive integers/);
    expect(() => createParitySession({
      ...options,
      environment: { ...environment },
    })).toThrow(/must be immutable/);
    expect(() => createParitySession({
      ...options,
      adapters: {
        ...registered,
        react: Object.freeze({ mode: 'vue', mount }),
      } as unknown as Readonly<Record<RendererMode, ParityAdapter>>,
    })).toThrow(/not registered correctly/);
    const invalidSnapshot = Object.freeze({
      state: Object.freeze({ ...initial.state, diagnostics: Object.freeze([]) }),
      scene: initial.scene,
    }) as unknown as ResolvedSnapshot;
    expect(() => createParitySession({ ...options, snapshot: invalidSnapshot })).toThrow(
      /share one diagnostics array/,
    );
    expect(mount).not.toHaveBeenCalled();
    const validSession = createParitySession(options);
    await validSession.open();
    expect(() => validSession.updateSharedSnapshot(invalidSnapshot)).toThrow(
      /share one diagnostics array/,
    );
    validSession.dispose();
  });

  test('retains the last complete pane set on failure and disposes only superseded candidates', async () => {
    const initial = await snapshot();
    const updated = nextSnapshot(initial);
    const dimensions = Object.freeze({ width: 640, height: 360 });
    const environment = Object.freeze({
      colorScheme: 'light' as const,
      reducedMotion: true,
      deviceScaleFactor: 1,
      locale: 'en-US',
      timeZone: 'UTC',
      fontFamily: 'Inter',
      clock: '2026-09-27T00:00:00.000Z',
      animations: 'disabled' as const,
    });
    const disposals: Array<Readonly<{ mode: RendererMode; dispose: Mock }>> = [];
    let failReact = false;
    const controlled = Object.fromEntries((['vue', 'react', 'vanilla'] as const).map(mode => [
      mode,
      Object.freeze({
        mode,
        mount: (input: ParityMountInput) => {
          const output = input.container.ownerDocument.createElement('div');
          output.textContent = `${mode}:${input.state === initial.state ? 'initial' : 'updated'}`;
          input.container.append(output);
          if (mode === 'react' && failReact) throw new Error('private renderer failure');
          const dispose = vi.fn();
          disposals.push(Object.freeze({ mode, dispose }));
          return Object.freeze({ dispose });
        },
      }),
    ])) as unknown as Readonly<Record<RendererMode, ParityAdapter>>;
    const host = document.createElement('main');
    const session = playground.createPlaygroundParitySession({
      container: host,
      modes: ['vue', 'react', 'vanilla'],
      snapshot: initial,
      dimensions,
      environment,
      adapters: controlled,
    });

    const opened = await session.open();
    expect(opened.ok).toBe(true);
    const completeView = session.getView();
    const completeMarkup = host.innerHTML;
    failReact = true;
    const failed = await session.updateSharedSnapshot(updated);

    expect(failed).toMatchObject({
      ok: false,
      failedMode: 'react',
      view: completeView,
      diagnostic: {
        code: 'DESIGNER_PLAYGROUND_RENDERER_MOUNT_FAILED',
        safeDetails: { adapter: 'react' },
      },
    });
    expect(session.getView()).toBe(completeView);
    expect(host.innerHTML).toBe(completeMarkup);
    expect(disposals.slice(0, 3).every(({ dispose }) => dispose.mock.calls.length === 0)).toBe(true);
    expect(disposals[3]?.mode).toBe('vue');
    expect(disposals[3]?.dispose).toHaveBeenCalledTimes(1);

    failReact = false;
    await expect(session.updateSharedSnapshot(updated)).resolves.toMatchObject({ ok: true });
    for (const { dispose } of disposals.slice(0, 3)) expect(dispose).toHaveBeenCalledTimes(1);
    for (const { dispose } of disposals.slice(4)) expect(dispose).not.toHaveBeenCalled();
    session.dispose();
    session.dispose();
    for (const { dispose } of disposals.slice(4)) expect(dispose).toHaveBeenCalledTimes(1);
    await expect(session.open()).rejects.toThrow(/disposed/);
  });

  test('serializes overlapping shared snapshot transitions in publication order', async () => {
    const initial = await snapshot();
    const firstNext = nextSnapshot(initial);
    const secondNext = nextSnapshot(firstNext);
    const dimensions = Object.freeze({ width: 320, height: 240 });
    const environment = Object.freeze({
      colorScheme: 'light' as const,
      reducedMotion: true,
      deviceScaleFactor: 1,
      locale: 'en-US',
      timeZone: 'UTC',
      fontFamily: 'Inter',
      clock: '2026-09-27T00:00:00.000Z',
      animations: 'disabled' as const,
    });
    let releaseFirst!: () => void;
    const firstGate = new Promise<void>(resolve => {
      releaseFirst = resolve;
    });
    const seen: ParityMountInput[] = [];
    const serializedAdapters = Object.fromEntries(
      (['vue', 'react', 'vanilla'] as const).map(mode => [
        mode,
        Object.freeze({
          mode,
          mount: async (input: ParityMountInput) => {
            seen.push(input);
            if (mode === 'vue' && input.state === firstNext.state) await firstGate;
            return Object.freeze({ dispose: vi.fn() });
          },
        }),
      ]),
    ) as unknown as Readonly<Record<RendererMode, ParityAdapter>>;
    const session = playground.createPlaygroundParitySession({
      container: document.createElement('main'),
      modes: ['vue', 'react', 'vanilla'],
      snapshot: initial,
      dimensions,
      environment,
      adapters: serializedAdapters,
    });
    await session.open();
    const first = session.updateSharedSnapshot(firstNext);
    await vi.waitFor(() => {
      expect(seen.some(input => input.state === firstNext.state)).toBe(true);
    });
    const second = session.updateSharedSnapshot(secondNext);
    const reopened = session.open();
    await Promise.resolve();
    expect(seen.some(input => input.state === secondNext.state)).toBe(false);
    releaseFirst();
    await expect(first).resolves.toMatchObject({ ok: true });
    await expect(second).resolves.toMatchObject({ ok: true });
    await expect(reopened).resolves.toMatchObject({
      ok: true,
      view: { snapshot: secondNext },
    });
    expect(seen.slice(3).map(input => input.state)).toEqual([
      firstNext.state,
      firstNext.state,
      firstNext.state,
      secondNext.state,
      secondNext.state,
      secondNext.state,
      secondNext.state,
      secondNext.state,
      secondNext.state,
    ]);
    expect(session.getView()?.snapshot).toBe(secondNext);
    session.dispose();
  });

  test('rejects ambiguous or executable corpus values and leaves mutable caller values untouched', () => {
    const compare = playground.comparePlaygroundParityCorpus;
    const expected = { list: [1, 2], label: 'approved' };
    const actual = { list: [1, 3], label: 'approved' };
    const corpus = [{ fixtureId: 'mutable', expected, renderers: { vue: actual } }];
    expect(compare(corpus)).toMatchObject([
      { fixtureId: 'mutable', renderer: 'vue', path: '$["list"][1]' },
    ]);
    expect(Object.isFrozen(corpus)).toBe(false);
    expect(Object.isFrozen(expected)).toBe(false);
    expect(Object.isFrozen(actual)).toBe(false);

    expect(() => compare([
      { fixtureId: 'duplicate', expected: null, renderers: {} },
      { fixtureId: 'duplicate', expected: null, renderers: {} },
    ])).toThrow(/Duplicate/);
    expect(() => compare([
      { fixtureId: 'number', expected: Number.POSITIVE_INFINITY, renderers: {} },
    ])).toThrow(/non-finite/);
    expect(() => compare([
      {
        fixtureId: 'accessor',
        expected: Object.defineProperty({}, 'value', { enumerable: true, get: () => 1 }),
        renderers: {},
      } as unknown as CorpusCase,

    ])).toThrow(/unsupported property/);
    expect(() => compare([
      { fixtureId: 'instance', expected: new Date() as unknown as Comparable, renderers: {} },
    ])).toThrow(/class instance/);
    const cycle: { self?: unknown } = {};
    cycle.self = cycle;
    expect(() => compare([
      { fixtureId: 'cycle', expected: cycle as Comparable, renderers: {} },
    ])).toThrow(/cycle/);
  });

  test('rejects awaited pane updates before their generation commits without deadlocking open', async () => {
    const initial = await snapshot();
    const dimensions = Object.freeze({ width: 320, height: 240 });
    const environment = Object.freeze({
      colorScheme: 'light' as const,
      reducedMotion: true,
      deviceScaleFactor: 1,
      locale: 'en-US',
      timeZone: 'UTC',
      fontFamily: 'Inter',
      clock: '2026-09-27T00:00:00.000Z',
      animations: 'disabled' as const,
    });
    const precommitAdapters = Object.fromEntries((['vue', 'react', 'vanilla'] as const).map(mode => [
      mode,
      Object.freeze({
        mode,
        mount: async (input: ParityMountInput) => {
          await expect(input.updateSharedSnapshot(initial)).rejects.toThrow(/not active/);
          return Object.freeze({ dispose: vi.fn() });
        },
      }),
    ])) as unknown as Readonly<Record<RendererMode, ParityAdapter>>;
    const session = playground.createPlaygroundParitySession({
      container: document.createElement('main'),
      modes: ['vue', 'react'],
      snapshot: initial,
      dimensions,
      environment,
      adapters: precommitAdapters,
    });
    await expect(session.open()).resolves.toMatchObject({ ok: true });
    session.dispose();
  });
  test('real parity wrappers apply the canonical viewport and publish host-resolved node interactions', async () => {
    const nodeClick = vi.fn();
    const handlers = defineWorkflowInteractionHandlers({ nodeClick });
    const result = await playground.runWorkflowFixture('nested-workflows', {
      theme: resolveBuiltInDesignerTheme('light'),
      sourceAdapter: hexasyncSourceAdapter,
      interactions: { handlers, requests: [] },
    });
    const populatedState = Object.freeze({
      profile: profile(),
      workflow: result.workflow,
      design: result.design,
      selection: result.scene.selection,
      viewportTarget: result.design.viewport ?? null,
      diagnostics: result.scene.diagnostics,
    });
    const populated = Object.freeze({ state: populatedState, scene: result.scene });
    const updated = nextSnapshot(populated);
    const emptyScene = Object.freeze({
      ...result.scene,
      nodes: Object.freeze([]),
      routes: Object.freeze([]),
    });
    const initial = Object.freeze({ state: populatedState, scene: emptyScene });
    const designer = {
      getCurrentDesign: () => populated.state.design,
      applyDesign: vi.fn(),
      resetDesign: vi.fn(),
      relayout: vi.fn(),
      focus: vi.fn(),
      navigate: vi.fn(),
      getInteractionAvailability: () => result.interactions.availability,
      dispose: vi.fn(),
    } as unknown as WorkflowDesignerFacade;
    const dimensions = Object.freeze({ width: 640, height: 480 });
    const environment = Object.freeze({
      colorScheme: 'light' as const,
      reducedMotion: true,
      deviceScaleFactor: 1,
      locale: 'en-US',
      timeZone: 'UTC',
      fontFamily: 'Inter',
      clock: '2026-09-27T00:00:00.000Z',
      animations: 'disabled' as const,
    });
    const applied: RendererMode[] = [];
    const resolved: RendererMode[] = [];
    const bridge = (mode: RendererMode): playground.PlaygroundParityRendererBridge => ({
      applyCanonicalViewport: input => {
        expect(input.mode).toBe(mode);
        expect(input.viewportTarget).toBe(initial.state.viewportTarget);
        applied.push(mode);
      },
      resolveSharedSnapshot: interaction => {
        expect(interaction.viewportTarget).toBe(initial.state.viewportTarget);
        resolved.push(mode);
        return updated;
      },
    });
    const host = document.createElement('main');
    document.body.append(host);
    const resizeObserverDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'ResizeObserver');
    Object.defineProperty(globalThis, 'ResizeObserver', {
      configurable: true,
      writable: true,
      value: class {
        public observe(): void {}
        public unobserve(): void {}
        public disconnect(): void {}
      },
    });
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const session = playground.createPlaygroundParitySession({
      container: host,
      modes: ['vue', 'react', 'vanilla'],
      snapshot: initial,
      dimensions,
      environment,
      adapters: {
        react: playground.createReactPlaygroundParityRendererAdapter({
          designer,
          handlers,
          parity: bridge('react'),
        }),
        vue: playground.createVuePlaygroundParityRendererAdapter({
          props: { designer, handlers },
          parity: bridge('vue'),
        }),
        vanilla: playground.createVanillaPlaygroundParityRendererAdapter({
          designer,
          handlers,
          parity: bridge('vanilla'),
        }),
      },
    });
    try {
      await expect(session.open()).resolves.toMatchObject({ ok: true });
      expect(applied).toEqual(['vue', 'react', 'vanilla']);
      const vanillaPane = document.createElement('section');
      host.append(vanillaPane);
      const updateSharedSnapshot = vi.fn(async () => ({ ok: true as const, view: session.getView()! }));
      const vanillaMount = await playground.createVanillaPlaygroundParityRendererAdapter({
        designer,
        handlers,
        parity: bridge('vanilla'),
      }).mount({
        mode: 'vanilla',
        container: vanillaPane,
        state: populated.state,
        scene: populated.scene,
        dimensions,
        environment,
        updateSharedSnapshot,
      });
      const node = vanillaPane.querySelector('[data-hexasync-node-id]');
      expect(node).not.toBeNull();
      node!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await vi.waitFor(() => expect(resolved).toContain('vanilla'));
      expect(nodeClick).toHaveBeenCalledOnce();
      expect(updateSharedSnapshot).toHaveBeenCalledWith(updated);
      vanillaMount.dispose();
    } finally {
      session.dispose();
      host.remove();
      consoleError.mockRestore();
      if (resizeObserverDescriptor === undefined) {
        Reflect.deleteProperty(globalThis, 'ResizeObserver');
      } else {
        Object.defineProperty(globalThis, 'ResizeObserver', resizeObserverDescriptor);
      }
    }
  });

  test('compares real fixture captures to core-owned expected output without rewriting renderer results', async () => {
    const results = await Promise.all(playground.REAL_WORKFLOW_FIXTURES.map(fixture =>
      playground.runWorkflowFixture(fixture, {
        theme: resolveBuiltInDesignerTheme('light'),
        sourceAdapter: hexasyncSourceAdapter,
      })));
    const rendererEvidence = results.map(result => Object.freeze({
      reference: result.renderers,
      bytes: JSON.stringify(result.renderers),
    }));
    expect(playground.comparePlaygroundParityCorpus(results.map(result => result.parity))).toEqual([]);
    for (let index = 0; index < results.length; index += 1) {
      expect(results[index]!.renderers).toBe(rendererEvidence[index]!.reference);
      expect(JSON.stringify(results[index]!.renderers)).toBe(rendererEvidence[index]!.bytes);
    }
    const result = results.find(candidate => candidate.fixtureId === 'nested-workflows')!;
    const rendererBytes = JSON.stringify(result.renderers);
    const vanillaComparable = result.parity.renderers.vanilla;

    const driftedReact = JSON.parse(
      JSON.stringify(result.parity.renderers.react),
    ) as { nodes: Array<[string, number, boolean, boolean]> };
    driftedReact.nodes[0]![0] = `${driftedReact.nodes[0]![0]}-drift`;
    const mismatch = playground.comparePlaygroundParityCorpus([{
      fixtureId: result.fixtureId,
      expected: result.parity.expected,
      renderers: {
        ...result.parity.renderers,
        react: driftedReact,
      },
    }]);
    expect(mismatch).toMatchObject([
      {
        fixtureId: 'nested-workflows',
        renderer: 'react',
        path: '$["nodes"][0][0]',
      },
    ]);
    expect(result.parity.renderers.vanilla).toBe(vanillaComparable);
    expect(JSON.stringify(result.renderers)).toBe(rendererBytes);
  });
});

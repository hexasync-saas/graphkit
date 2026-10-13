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
  type WorkflowDesignerFacade,
  type WorkflowNavigationSelection,
  type WorkflowRendererScene,
  type WorkflowStep,
} from '@beehexa/workflow-designer-core';
import { Fragment, createElement, useEffect, type ReactNode } from 'react';
import { defineComponent, h, inject, onMounted, onUnmounted } from 'vue';
import { describe, expect, test, vi } from 'vitest';
import * as playground from '../index.js';
import { hexasyncSourceAdapter } from './hexasyncSourceAdapter.fixture.js';

type PlaygroundRendererMode = 'vue' | 'react' | 'vanilla';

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

type MountInput<TStep extends WorkflowStep = WorkflowStep> = ResolvedSnapshot<TStep> & Readonly<{
  mode: PlaygroundRendererMode;
  container: Element;
}>;

type MountHandle = Readonly<{ dispose: () => void }>;
type RendererAdapter = Readonly<{
  mode: PlaygroundRendererMode;
  mount: (input: MountInput) => MountHandle | Promise<MountHandle>;
}>;

type ActivationResult =
  | Readonly<{ ok: true; mode: PlaygroundRendererMode; snapshot: ResolvedSnapshot }>
  | Readonly<{
      ok: false;
      mode: PlaygroundRendererMode;
      activeMode: PlaygroundRendererMode | null;
      snapshot: ResolvedSnapshot;
      diagnostic: DesignerDiagnostic;
    }>;

type PlaygroundSession = Readonly<{
  getSnapshot: () => ResolvedSnapshot;
  getActiveMode: () => PlaygroundRendererMode | null;
  activate: (mode: PlaygroundRendererMode) => Promise<ActivationResult>;
  dispose: () => void;
}>;

type CreatePlaygroundSession = (input: Readonly<{
  container: Element;
  snapshot: ResolvedSnapshot;
  adapters: Readonly<Record<PlaygroundRendererMode, RendererAdapter>>;
}>) => PlaygroundSession;

const requireCreatePlaygroundSession = (): CreatePlaygroundSession => {
  const candidate = (playground as Readonly<Record<string, unknown>>).createPlaygroundSession;
  expect(candidate, 'Story 2.1 public playground session factory').toBeTypeOf('function');
  return candidate as CreatePlaygroundSession;
};

const profile = (): CompiledDesignerProfile => compileDesignerProfile({
  schemaVersion: 1,
  metadata: { id: 'story-2-1', name: 'Shared renderer state' },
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

const successfulAdapter = (
  mode: PlaygroundRendererMode,
  seen: MountInput[],
  dispose: () => void,
): RendererAdapter => ({
  mode,
  mount: input => {
    seen.push(input);
    const view = input.container.ownerDocument.createElement('section');
    view.dataset.rendererMode = mode;
    view.textContent = `${mode} view`;
    input.container.append(view);
    return Object.freeze({ dispose });
  },
});

describe('Story 2.1 — one shared playground state across renderer modes', () => {
  test('[P0] activates Vue, React, and vanilla with exact canonical state and scene identities (AC-1)', async () => {
    // Given one canonical resolved snapshot and all three registered renderer modes
    const createPlaygroundSession = requireCreatePlaygroundSession();
    const initial = await snapshot();
    const host = document.createElement('main');
    const seen: MountInput[] = [];
    const disposers: Record<PlaygroundRendererMode, (() => void)[]> = {
      vue: [],
      react: [],
      vanilla: [],
    };
    const adapters = Object.fromEntries((['vue', 'react', 'vanilla'] as const).map(mode => [
      mode,
      {
        mode,
        mount: (input: MountInput) => {
          seen.push(input);
          const view = input.container.ownerDocument.createElement('section');
          view.dataset.rendererMode = mode;
          view.textContent = `${mode} view`;
          input.container.append(view);
          const dispose = vi.fn();
          disposers[mode].push(dispose);
          return Object.freeze({ dispose });
        },
      },
    ])) as unknown as Readonly<Record<PlaygroundRendererMode, RendererAdapter>>;
    const session = createPlaygroundSession({ container: host, snapshot: initial, adapters });

    // When the user activates each mode and returns to Vue
    for (const mode of ['vue', 'react', 'vanilla', 'vue'] as const) {
      const activation = await session.activate(mode);
      expect(activation).toMatchObject({ ok: true, mode });
      expect(activation.snapshot).toBe(initial);
      expect(session.getSnapshot()).toBe(initial);
      expect(session.getActiveMode()).toBe(mode);
    }

    // Then every adapter receives the exact same canonical state and scene
    expect(seen.map(input => input.mode)).toEqual(['vue', 'react', 'vanilla', 'vue']);
    for (const input of seen) {
      expect(input.state).toBe(initial.state);
      expect(input.scene).toBe(initial.scene);
      expect(input.state.profile).toBe(initial.state.profile);
      expect(input.state.workflow).toBe(initial.state.workflow);
      expect(input.state.design).toBe(initial.state.design);
      expect(input.state.selection).toBe(initial.scene.selection);
      expect(input.state.viewportTarget).toBe(initial.state.design.viewport);
      expect(input.state.diagnostics).toBe(initial.scene.diagnostics);
      expect((input.container as HTMLElement).style.width).toBe('100%');
      expect((input.container as HTMLElement).style.height).toBe('100%');
    }
    expect(host.querySelector('[data-renderer-mode="vue"]')?.textContent).toBe('vue view');
    expect(disposers.vue).toHaveLength(2);
    expect(disposers.vue[0]).toHaveBeenCalledTimes(1);
    expect(disposers.vue[1]).not.toHaveBeenCalled();
    expect(disposers.react[0]).toHaveBeenCalledTimes(1);
    expect(disposers.vanilla[0]).toHaveBeenCalledTimes(1);

    session.dispose();
    session.dispose();
    expect(disposers.vue[1]).toHaveBeenCalledTimes(1);
    await expect(session.activate('react')).rejects.toThrow('Playground session is disposed.');
  });

  test('[P0] keeps the prior view on failed mount and shares one adapter diagnostic (AC-2, AC-3)', async () => {
    // Given a committed vanilla view and a React adapter that fails after writing partial candidate output
    const createPlaygroundSession = requireCreatePlaygroundSession();
    const initial = await snapshot();
    const host = document.createElement('main');
    const vanillaDispose = vi.fn();
    const vueSeen: MountInput[] = [];
    const failingReact: RendererAdapter = {
      mode: 'react',
      mount: async input => {
        const partial = input.container.ownerDocument.createElement('section');
        partial.dataset.rendererMode = 'react';
        partial.textContent = 'partial React view';
        input.container.append(partial);
        await Promise.resolve();
        throw new Error('raw adapter exception must not escape');
      },
    };
    const adapters: Readonly<Record<PlaygroundRendererMode, RendererAdapter>> = {
      vanilla: successfulAdapter('vanilla', [], vanillaDispose),
      react: failingReact,
      vue: successfulAdapter('vue', vueSeen, vi.fn()),
    };
    const session = createPlaygroundSession({ container: host, snapshot: initial, adapters });

    // When React activation fails after vanilla has committed
    await expect(session.activate('vanilla')).resolves.toMatchObject({ ok: true, mode: 'vanilla' });
    const failure = await session.activate('react');

    // Then vanilla remains available and one shared immutable diagnostic records the failed adapter
    expect(failure).toMatchObject({
      ok: false,
      mode: 'react',
      activeMode: 'vanilla',
      diagnostic: {
        code: 'DESIGNER_PLAYGROUND_RENDERER_MOUNT_FAILED',
        severity: 'error',
        phase: 'compatibility',
        workflowPath: initial.scene.workflowPath,
        safeDetails: { adapter: 'react' },
      },
    });
    if (failure.ok) throw new Error('Expected failed React activation.');
    expect(session.getActiveMode()).toBe('vanilla');
    expect(vanillaDispose).not.toHaveBeenCalled();
    expect(host.querySelector('[data-renderer-mode="vanilla"]')?.textContent).toBe('vanilla view');
    expect(host.querySelector('[data-renderer-mode="react"]')).toBeNull();

    const afterFailure = session.getSnapshot();
    expect(afterFailure).toBe(failure.snapshot);
    expect(afterFailure).not.toBe(initial);
    expect(afterFailure.state).not.toBe(initial.state);
    expect(afterFailure.scene).not.toBe(initial.scene);
    expect(afterFailure.state.profile).toBe(initial.state.profile);
    expect(afterFailure.state.workflow).toBe(initial.state.workflow);
    expect(afterFailure.state.design).toBe(initial.state.design);
    expect(afterFailure.state.selection).toBe(initial.state.selection);
    expect(afterFailure.state.viewportTarget).toBe(initial.state.viewportTarget);
    expect(afterFailure.scene.theme).toBe(initial.scene.theme);
    expect(afterFailure.scene.nodes).toBe(initial.scene.nodes);
    expect(afterFailure.scene.routes).toBe(initial.scene.routes);
    expect(afterFailure.scene.diagnosticMarkers).toBe(initial.scene.diagnosticMarkers);
    expect(afterFailure.scene.selection).toBe(initial.scene.selection);
    expect(afterFailure.scene.preferences).toBe(initial.scene.preferences);
    expect(afterFailure.state.diagnostics).toBe(afterFailure.scene.diagnostics);
    expect(afterFailure.state.diagnostics).toHaveLength(initial.state.diagnostics.length + 1);
    expect(afterFailure.state.diagnostics.at(-1)).toBe(failure.diagnostic);
    expect(Object.isFrozen(failure.diagnostic)).toBe(true);
    expect(Object.isFrozen(failure.diagnostic.safeDetails)).toBe(true);
    const equivalentDiagnostic = playground.createPlaygroundRendererMountDiagnostic({
      adapter: 'react',
      workflowPath: initial.scene.workflowPath,
    });
    const otherAdapterDiagnostic = playground.createPlaygroundRendererMountDiagnostic({
      adapter: 'vue',
      workflowPath: initial.scene.workflowPath,
    });
    expect(equivalentDiagnostic.id).toBe(failure.diagnostic.id);
    expect(otherAdapterDiagnostic.id).not.toBe(failure.diagnostic.id);
    expect(Object.isFrozen(failure.diagnostic.workflowPath)).toBe(true);
    expect(Object.isFrozen(afterFailure)).toBe(true);
    expect(Object.isFrozen(afterFailure.state)).toBe(true);
    expect(Object.isFrozen(afterFailure.scene)).toBe(true);
    expect(Object.isFrozen(afterFailure.state.diagnostics)).toBe(true);

    const retry = await session.activate('react');
    expect(retry).toMatchObject({ ok: false, mode: 'react', activeMode: 'vanilla' });
    if (retry.ok) throw new Error('Expected repeated React activation to fail.');
    expect(retry.diagnostic).toBe(failure.diagnostic);
    expect(session.getSnapshot().state.diagnostics).toBe(afterFailure.state.diagnostics);
    expect(session.getSnapshot().state.diagnostics.filter(diagnostic =>
      diagnostic.code === 'DESIGNER_PLAYGROUND_RENDERER_MOUNT_FAILED')).toHaveLength(1);
    expect(vanillaDispose).not.toHaveBeenCalled();

    await expect(session.activate('vue')).resolves.toMatchObject({ ok: true, mode: 'vue' });
    expect(vueSeen).toHaveLength(1);
    expect(vueSeen[0]?.state).toBe(afterFailure.state);
    expect(vueSeen[0]?.scene).toBe(afterFailure.scene);
    expect(vanillaDispose).toHaveBeenCalledTimes(1);

    session.dispose();
  });

  test('[P0] serializes overlapping activations and retains each failure diagnostic', async () => {
    const createPlaygroundSession = requireCreatePlaygroundSession();
    const initial = await snapshot();
    const host = document.createElement('main');
    const vanillaDispose = vi.fn();
    const reactDisposes = [vi.fn(), vi.fn()];
    const vueDisposes = [vi.fn(), vi.fn()];
    let reactMountCount = 0;
    let vueMountCount = 0;
    let resolveReactSuccess: ((handle: MountHandle) => void) | undefined;
    let rejectReactFailure: ((reason?: unknown) => void) | undefined;
    const react: RendererAdapter = {
      mode: 'react',
      mount: input => {
        const view = input.container.ownerDocument.createElement('section');
        view.dataset.rendererMode = 'react';
        input.container.append(view);
        const mountIndex = reactMountCount++;
        if (mountIndex === 0) {
          return new Promise<MountHandle>(resolve => {
            resolveReactSuccess = resolve;
          });
        }
        return new Promise<MountHandle>((_resolve, reject) => {
          rejectReactFailure = reject;
        });
      },
    };
    const vue: RendererAdapter = {
      mode: 'vue',
      mount: async input => {
        const view = input.container.ownerDocument.createElement('section');
        view.dataset.rendererMode = 'vue';
        input.container.append(view);
        const mountIndex = vueMountCount++;
        if (mountIndex === 1) {
          await Promise.resolve();
          throw new Error('delayed Vue candidate rejection');
        }
        return Object.freeze({ dispose: vueDisposes[mountIndex]! });
      },
    };
    const session = createPlaygroundSession({
      container: host,
      snapshot: initial,
      adapters: {
        vanilla: successfulAdapter('vanilla', [], vanillaDispose),
        react,
        vue,
      },
    });

    await session.activate('vanilla');
    const firstReact = session.activate('react');
    const firstVue = session.activate('vue');
    await Promise.resolve();
    expect(reactMountCount).toBe(1);
    expect(vueMountCount).toBe(0);
    expect(resolveReactSuccess).toBeTypeOf('function');
    resolveReactSuccess?.(Object.freeze({ dispose: reactDisposes[0]! }));
    await expect(firstReact).resolves.toMatchObject({ ok: true, mode: 'react' });
    await expect(firstVue).resolves.toMatchObject({ ok: true, mode: 'vue' });
    expect(session.getActiveMode()).toBe('vue');
    expect(reactDisposes[0]).toHaveBeenCalledTimes(1);
    expect(vueDisposes[0]).not.toHaveBeenCalled();

    const failedReact = session.activate('react');
    const failedVue = session.activate('vue');
    await Promise.resolve();
    expect(reactMountCount).toBe(2);
    expect(vueMountCount).toBe(1);
    expect(rejectReactFailure).toBeTypeOf('function');
    rejectReactFailure?.(new Error('delayed React candidate rejection'));
    await expect(failedReact).resolves.toMatchObject({
      ok: false,
      mode: 'react',
      activeMode: 'vue',
    });
    await expect(failedVue).resolves.toMatchObject({
      ok: false,
      mode: 'vue',
      activeMode: 'vue',
    });
    expect(vueMountCount).toBe(2);
    expect(session.getSnapshot().state.diagnostics
      .filter(diagnostic => diagnostic.code === 'DESIGNER_PLAYGROUND_RENDERER_MOUNT_FAILED')
      .map(diagnostic => diagnostic.safeDetails?.adapter)).toEqual(['react', 'vue']);
    expect(host.querySelector('[data-renderer-mode="vue"]')).not.toBeNull();
    expect(vueDisposes[0]).not.toHaveBeenCalled();

    session.dispose();
    expect(vueDisposes[0]).toHaveBeenCalledTimes(1);
  });

  test('[P0] rejects a commit disposed by a custom-element callback during publication', async () => {
    const createPlaygroundSession = requireCreatePlaygroundSession();
    const initial = await snapshot();
    const host = document.createElement('main');
    document.body.append(host);
    const priorDispose = vi.fn();
    const candidateDispose = vi.fn();
    let session: PlaygroundSession;
    const disposerElementName = `story-disposer-${crypto.randomUUID()}`;
    customElements.define(disposerElementName, class extends HTMLElement {
      public disconnectedCallback(): void {
        session.dispose();
      }
    });
    const adapters: Readonly<Record<PlaygroundRendererMode, RendererAdapter>> = {
      vanilla: {
        mode: 'vanilla',
        mount: input => {
          input.container.append(input.container.ownerDocument.createElement(disposerElementName));
          return Object.freeze({ dispose: priorDispose });
        },
      },
      react: successfulAdapter('react', [], candidateDispose),
      vue: successfulAdapter('vue', [], vi.fn()),
    };
    session = createPlaygroundSession({ container: host, snapshot: initial, adapters });

    try {
      await session.activate('vanilla');
      await expect(session.activate('react')).rejects.toThrow('Playground session is disposed.');

      expect(priorDispose).toHaveBeenCalledTimes(1);
      expect(candidateDispose).toHaveBeenCalledTimes(1);
      expect(session.getActiveMode()).toBeNull();
      expect(host.childElementCount).toBe(0);
    } finally {
      session.dispose();
      host.remove();
    }
  });

  test('[P0] rejects a commit disposed reentrantly while retiring the prior mount', async () => {
    const createPlaygroundSession = requireCreatePlaygroundSession();
    const initial = await snapshot();
    const host = document.createElement('main');
    const candidateDispose = vi.fn();
    let session: PlaygroundSession;
    const priorDispose = vi.fn(() => session.dispose());
    session = createPlaygroundSession({
      container: host,
      snapshot: initial,
      adapters: {
        vanilla: successfulAdapter('vanilla', [], priorDispose),
        react: successfulAdapter('react', [], candidateDispose),
        vue: successfulAdapter('vue', [], vi.fn()),
      },
    });

    await session.activate('vanilla');
    await expect(session.activate('react')).rejects.toThrow('Playground session is disposed.');
    expect(priorDispose).toHaveBeenCalledTimes(1);
    expect(candidateDispose).toHaveBeenCalledTimes(1);
    expect(session.getActiveMode()).toBeNull();
    expect(host.childElementCount).toBe(0);
  });

  test('[P1] mounts the public React, Vue, and vanilla renderer wrappers', async () => {
    const createPlaygroundSession = requireCreatePlaygroundSession();
    const populated = await snapshot();
    const initial = Object.freeze({
      state: populated.state,
      scene: Object.freeze({
        ...populated.scene,
        nodes: Object.freeze([]),
        routes: Object.freeze([]),
        diagnosticMarkers: Object.freeze([]),
      }),
    });
    const host = document.createElement('main');
    const failureHost = document.createElement('main');
    const frameworkFailureHost = document.createElement('main');
    document.body.append(host, failureHost, frameworkFailureHost);
    host.style.width = '1200px';
    host.style.height = '800px';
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
    const availability = (await playground.runWorkflowFixture('nested-workflows', {
      theme: resolveBuiltInDesignerTheme('light'),
      sourceAdapter: hexasyncSourceAdapter,
    })).interactions.availability;
    const designer = {
      getCurrentDesign: () => initial.state.design,
      applyDesign: vi.fn(),
      resetDesign: vi.fn(),
      relayout: vi.fn(),
      focus: vi.fn(),
      navigate: vi.fn(),
      getInteractionAvailability: () => availability,
      dispose: vi.fn(),
    } as unknown as WorkflowDesignerFacade;
    const handlers = defineWorkflowInteractionHandlers({});
    const reactReady = vi.fn();
    const vueReady = vi.fn();
    const injectedValues: unknown[] = [];
    const VueInjectionProbe = defineComponent({
      name: 'VueInjectionProbe',
      setup: () => {
        const configuredValue = inject('playground-host');
        injectedValues.push(configuredValue);
        return () => h('span', { 'data-vue-host-integration': configuredValue });
      },
    });
    const wrapRenderer = vi.fn((renderer: ReactNode) =>
      createElement('div', { 'data-react-host-integration': 'true' }, renderer));
    const configureApp = vi.fn((app: { provide: (key: string, value: string) => unknown }) => {
      app.provide('playground-host', 'configured');
    });
    const adapters = {
      react: playground.createReactPlaygroundRendererAdapter({
        designer,
        handlers,
        onReady: reactReady,
        wrapRenderer,
      }),
      vue: playground.createVuePlaygroundRendererAdapter({
        props: { designer, handlers },
        slots: { empty: () => [h(VueInjectionProbe)] },
        onGetDesigner: vueReady,
        configureApp,
      }),
      vanilla: playground.createVanillaPlaygroundRendererAdapter({
        designer,
        handlers,
      }),
    };
    const session = createPlaygroundSession({ container: host, snapshot: initial, adapters });

    const reactFailureCleanup = vi.fn();
    const ReactCleanupProbe = ({ children }: Readonly<{ children?: ReactNode }>): ReactNode => {
      useEffect(() => () => {
        reactFailureCleanup();
      }, []);
      return createElement(Fragment, null, children);
    };
    const vueFailureCleanup = vi.fn();
    const VueCleanupProbe = defineComponent({
      name: 'VueCleanupProbe',
      setup: () => {
        onUnmounted(vueFailureCleanup);
        return () => h('span');
      },
    });
    const firstVueListener = vi.fn();
    const finalVueListener = vi.fn();
    const vueHostErrorHandler = vi.fn();
    const failureSession = createPlaygroundSession({
      container: failureHost,
      snapshot: initial,
      adapters: {
        vanilla: successfulAdapter('vanilla', [], vi.fn()),
        react: playground.createReactPlaygroundRendererAdapter({
          designer,
          handlers,
          onReady: async () => {
            await Promise.resolve();
            throw new Error('React async readiness callback failed');
          },
          wrapRenderer: renderer => createElement(ReactCleanupProbe, null, renderer),
        }),
        vue: playground.createVuePlaygroundRendererAdapter({
          props: { designer, handlers },
          attrs: {
            onGetDesigner: [
              null,
              firstVueListener,
              () => {
                throw undefined;
              },
            ],
          },
          slots: { empty: () => [h(VueCleanupProbe)] },
          onGetDesigner: finalVueListener,
          configureApp: app => {
            app.config.errorHandler = vueHostErrorHandler;
          },
        }),
      },
    });

    const ReactRenderFailureProbe = (): ReactNode => {
      throw new Error('React render failed');
    };
    const VueMountFailureProbe = defineComponent({
      name: 'VueMountFailureProbe',
      setup: () => {
        onMounted(() => {
          throw new Error('Vue mounted hook failed');
        });
        return () => h('span');
      },
    });
    const frameworkFailureSession = createPlaygroundSession({
      container: frameworkFailureHost,
      snapshot: initial,
      adapters: {
        vanilla: successfulAdapter('vanilla', [], vi.fn()),
        react: playground.createReactPlaygroundRendererAdapter({
          designer,
          handlers,
          wrapRenderer: () => createElement(ReactRenderFailureProbe),
        }),
        vue: playground.createVuePlaygroundRendererAdapter({
          props: { designer, handlers },
          slots: { empty: () => [h(VueMountFailureProbe)] },
        }),
      },
    });

    try {
      await expect(session.activate('react')).resolves.toMatchObject({ ok: true, mode: 'react' });
      expect(reactReady).toHaveBeenCalledWith(designer);
      expect(wrapRenderer).toHaveBeenCalledTimes(1);
      expect(host.querySelector('[data-react-host-integration="true"]')).not.toBeNull();
      await expect(session.activate('vue')).resolves.toMatchObject({ ok: true, mode: 'vue' });
      expect(vueReady).toHaveBeenCalledWith(designer);
      expect(configureApp).toHaveBeenCalledTimes(1);
      expect(injectedValues).toEqual(['configured']);
      expect(host.querySelector('[data-vue-host-integration="configured"]')).not.toBeNull();
      await expect(session.activate('vanilla')).resolves.toMatchObject({ ok: true, mode: 'vanilla' });
      expect(host.querySelector('[data-hexasync-workflow-renderer]')).not.toBeNull();
      expect(session.getSnapshot()).toBe(initial);

      await failureSession.activate('vanilla');
      const reactFailure = await failureSession.activate('react');
      expect(reactFailureCleanup).toHaveBeenCalledTimes(1);
      expect(reactFailure).toMatchObject({
        ok: false,
        mode: 'react',
        activeMode: 'vanilla',
      });
      const vueFailure = await failureSession.activate('vue');
      expect(vueFailureCleanup).toHaveBeenCalledTimes(1);
      expect(vueFailure).toMatchObject({
        ok: false,
        mode: 'vue',
        activeMode: 'vanilla',
      });
      expect(firstVueListener).toHaveBeenCalledWith(designer);
      expect(finalVueListener).toHaveBeenCalledWith(designer);
      expect(vueHostErrorHandler).toHaveBeenCalled();
      expect(vueHostErrorHandler.mock.calls[0]?.[0]).toBeUndefined();
      expect(failureSession.getSnapshot().state.diagnostics
        .filter(diagnostic => diagnostic.code === 'DESIGNER_PLAYGROUND_RENDERER_MOUNT_FAILED')
        .map(diagnostic => diagnostic.safeDetails?.adapter)).toEqual(['react', 'vue']);

      await frameworkFailureSession.activate('vanilla');
      await expect(frameworkFailureSession.activate('react')).resolves.toMatchObject({
        ok: false,
        mode: 'react',
        activeMode: 'vanilla',
      });
      await expect(frameworkFailureSession.activate('vue')).resolves.toMatchObject({
        ok: false,
        mode: 'vue',
        activeMode: 'vanilla',
      });
    } finally {
      session.dispose();
      failureSession.dispose();
      frameworkFailureSession.dispose();
      frameworkFailureHost.remove();
      failureHost.remove();
      host.remove();
      consoleError.mockRestore();
      Reflect.deleteProperty(globalThis, 'ResizeObserver');
      if (resizeObserverDescriptor !== undefined) {
        Object.defineProperty(globalThis, 'ResizeObserver', resizeObserverDescriptor);
      }
    }
  });
});

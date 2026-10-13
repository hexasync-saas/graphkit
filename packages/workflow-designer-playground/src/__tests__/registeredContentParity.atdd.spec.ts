// @vitest-environment jsdom
/// <reference lib="dom" />

import { act, createElement } from 'react';
import type { ComponentType } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { createApp, defineComponent, h, nextTick, shallowRef } from 'vue';
import type { App, Component } from 'vue';
import type * as ReactFlowApi from '@xyflow/react';
import { VueFlow } from '@vue-flow/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  compile,
  defineWorkflowInteractionHandlers,
} from '@beehexa/workflow-designer-core';
import type {
  ContentContext,
  ContentLifecycleSignal,
  DesignerDiagnostic,
  WorkflowDefinition,
  WorkflowRendererScene,
} from '@beehexa/workflow-designer-core';
import { projectWorkflowSceneToReactFlow } from '@beehexa/workflow-designer-react';
import type {
  ReactWorkflowContentRegistry,
  ReactWorkflowNodeData,
} from '@beehexa/workflow-designer-react';
import {
  createVanillaWorkflowRenderer,
  projectWorkflowSceneToVanilla,
} from '@beehexa/workflow-designer-vanilla';
import type { VanillaWorkflowContentRegistry } from '@beehexa/workflow-designer-vanilla';
import { projectWorkflowSceneToVueFlow } from '@beehexa/workflow-designer-vue';
import type { VueWorkflowContentRegistry } from '@beehexa/workflow-designer-vue';
import {
  HOST_REGISTRATION_PROTOCOL_VERSION,
  createHostRegistrationRegistry,
  type ActiveHostRegistrationLease,
} from '@beehexa/workflow-designer-model';
vi.mock('@xyflow/react', async importOriginal => {
  const actual = await importOriginal<typeof ReactFlowApi>();
  // The mock factory is hoisted above static React initialization by Vitest.
  const react = await import('react');
  return {
    ...actual,
    Handle: (props: Readonly<Record<string, unknown>>) => react.createElement('span', {
      'aria-label': props['aria-label'],
    }),
    NodeResizer: () => react.createElement('span'),
  };
});


type Row = Readonly<Record<string, unknown>>;

// jsdom has no layout; supply only browser geometry and observer delivery.
beforeEach(() => {
  for (const property of ['offsetWidth', 'clientWidth', 'offsetHeight', 'clientHeight'] as const) {
    vi.spyOn(HTMLElement.prototype, property, 'get').mockImplementation(function (this: HTMLElement) {
      return property.endsWith('Width')
        ? Number.parseFloat(this.style.width) || 640
        : Number.parseFloat(this.style.height) || 480;
    });
  }
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const width = Number.parseFloat(this.style.width) || 640;
    const height = Number.parseFloat(this.style.height) || 480;
    return { x: 0, y: 0, left: 0, top: 0, right: width, bottom: height, width, height, toJSON: () => ({}) };
  });
  vi.stubGlobal('DOMMatrixReadOnly', class { readonly m22 = 1; });
  vi.stubGlobal('ResizeObserver', class {
    private readonly targets = new Set<Element>();
    constructor(private readonly callback: ResizeObserverCallback) {}
    observe(target: Element): void {
      this.targets.add(target);
      queueMicrotask(() => {
        if (!this.targets.has(target)) return;
        const contentRect = target.getBoundingClientRect();
        const size = { inlineSize: contentRect.width, blockSize: contentRect.height };
        this.callback([{
          target, contentRect, borderBoxSize: [size], contentBoxSize: [size], devicePixelContentBoxSize: [size],
        }], this as unknown as ResizeObserver);
      });
    }
    unobserve(target: Element): void { this.targets.delete(target); }
    disconnect(): void { this.targets.clear(); }
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const registration = {
  hostId: 'registered-content-parity',
  routeId: 'content-preview',
  protocolVersion: 1,
  adapter: { id: 'headless-contract', protocolVersion: 1, capabilities: [] },
} as const;

const profile = {
  schemaVersion: 1,
  metadata: { id: 'registered-content-parity', name: 'Registered content parity' },
  activeThemeId: 'light',
  themes: {},
  tokens: {},
  fallbackContentKey: 'parity.card',
  shapes: {
    default: { geometry: 'rectangle', sizing: { mode: 'fixed', width: 260, height: 76 } },
    unknown: { geometry: 'rectangle', sizing: { mode: 'fixed', width: 260, height: 76 } },
  },
  nodeRules: [],
  connectivityRules: [],
  canvas: {},
  sampleWorkflows: [],
} as const;

const sourceStep = { id: 'compiled-step', rootStep: true, name: 'Compiled step' } as const;
const workflow = {
  id: 'content-preview',
  name: 'Content preview',
  steps: [sourceStep],
} as unknown as WorkflowDefinition;
const design = {
  schemaVersion: 1,
  workflowPath: ['content-preview'],
  nodes: {},
  edges: {},
} as const;
const availability = {
  nodeDrag: { enabled: false, notifiesHost: true },
  nodeResize: { enabled: false, notifiesHost: true },
} as never;

const signalRecorder = (
  signals: ContentLifecycleSignal[],
) => (signal: ContentLifecycleSignal): void => {
  signals.push(signal);
};

const mountReactNode = async (
  scene: WorkflowRendererScene,
  content: ReactWorkflowContentRegistry,
  onDiagnostic?: (diagnostic: DesignerDiagnostic) => unknown,
  hostRegistration?: ActiveHostRegistrationLease<ContentContext>,
  onHostBusinessActionError?: (cause: unknown) => void,
): Promise<Readonly<{
  root: Root;
  render: (nextScene: WorkflowRendererScene) => Promise<void>;
  context: ContentContext;
  shell: Row;
  container: Element;
}>> => {
  const project = (nextScene: WorkflowRendererScene) => projectWorkflowSceneToReactFlow({
    workflow,
    scene: nextScene,
    availability,
    content,
    onContentDiagnostic: onDiagnostic,
    hostBusinessActions: hostRegistration?.getBusinessActions(),
    onHostBusinessActionError,
  });
  const first = project(scene);
  const container = document.createElement('div');
  const root = createRoot(container);
  const render = async (nextScene: WorkflowRendererScene): Promise<void> => {
    const projection = project(nextScene);
    const node = projection.nodes[0]!;
    const component = projection.nodeTypes[String(node.type)] as ComponentType<{
      data: ReactWorkflowNodeData;
    }>;
    await act(async () => root.render(createElement(component, { data: node.data })));
  };
  await render(scene);
  const node = first.nodes[0]!;
  return {
    root,
    render,
    context: node.data.contentContext!,
    shell: {
      x: node.position.x,
      y: node.position.y,
      width: node.width,
      height: node.height,
    },
    container,
  };
};

const mountVueNode = async (
  scene: WorkflowRendererScene,
  content: VueWorkflowContentRegistry,
  onDiagnostic?: (diagnostic: DesignerDiagnostic) => unknown,
  hostRegistration?: ActiveHostRegistrationLease<ContentContext>,
  onHostBusinessActionError?: (cause: unknown) => void,
): Promise<Readonly<{
  app: App;
  render: (nextScene: WorkflowRendererScene) => Promise<void>;
  context: ContentContext;
  shell: Row;
  container: Element;
}>> => {
  const project = (nextScene: WorkflowRendererScene) => projectWorkflowSceneToVueFlow({
    workflow,
    scene: nextScene,
    availability,
    content,
    onContentDiagnostic: onDiagnostic,
    hostBusinessActions: hostRegistration?.getBusinessActions(),
    onHostBusinessActionError,
  });
  const first = project(scene);
  const projection = shallowRef(first);
  const container = document.createElement('div');
  container.style.width = '640px';
  container.style.height = '480px';
  const app = createApp(defineComponent({
    setup: () => () => h(VueFlow as Component, {
      nodes: projection.value.nodes,
      edges: [],
      nodeTypes: projection.value.nodeTypes,
      onlyRenderVisibleElements: false,
    }),
  }));
  app.mount(container);
  await nextTick();
  await vi.waitFor(() => {
    expect(container.querySelector('.vue-flow__node [data-hexasync-node-content]')).not.toBeNull();
  });
  return {
    app,
    render: async nextScene => {
      projection.value = project(nextScene);
      await nextTick();
    },
    context: first.nodes[0]!.data!.contentContext!,
    shell: {
      x: first.nodes[0]!.position.x,
      y: first.nodes[0]!.position.y,
      width: first.nodes[0]!.width,
      height: first.nodes[0]!.height,
    },
    container,
  };
};

describe('Story 1.10 — compiler-to-adapter registered content parity', () => {
  it('preserves compiled identity, shell, lifecycle, and deterministic failures across public adapters', async () => {
    const compileInput = { profile, workflow, design, registrations: [registration] } as never;
    const firstResult = await compile(compileInput);
    const secondResult = await compile(compileInput);
    expect(firstResult.ok).toBe(true);
    expect(secondResult.ok).toBe(true);
    const firstScene = firstResult.scene!;
    const secondScene = secondResult.scene!;
    const delivery = firstScene.nodes[0]!.content.delivery!;
    expect(delivery.context.sourceStep).toBe(sourceStep);

    const reactSignals: ContentLifecycleSignal[] = [];
    const vueSignals: ContentLifecycleSignal[] = [];
    const vanillaSignals: ContentLifecycleSignal[] = [];
    const reactContent: ReactWorkflowContentRegistry = {
      'parity.card': {
        schemaVersion: 1,
        adapter: 'react',
        slots: { title: ({ context }) => createElement('span', null, context.presentation.visualLabel) },
        onLifecycle: signalRecorder(reactSignals),
      },
    };
    const VueTitle = defineComponent({
      props: ['context'],
      setup: props => () => h('span', String((props.context as ContentContext).presentation.visualLabel)),
    });
    const vueContent: VueWorkflowContentRegistry = {
      'parity.card': {
        schemaVersion: 1,
        adapter: 'vue',
        slots: { title: VueTitle },
        onLifecycle: signalRecorder(vueSignals),
      },
    };
    const vanillaContent: VanillaWorkflowContentRegistry = {
      'parity.card': {
        schemaVersion: 1,
        adapter: 'vanilla',
        slots: {
          title: ({ document: suppliedDocument, context }) => {
            const element = suppliedDocument.createElement('span');
            element.textContent = context.presentation.visualLabel;
            return element;
          },
        },
        onLifecycle: signalRecorder(vanillaSignals),
      },
    };

    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    const react = await mountReactNode(firstScene, reactContent);
    const vue = await mountVueNode(firstScene, vueContent);
    const handlers = defineWorkflowInteractionHandlers({});
    const vanillaContainer = document.createElement('main');
    const designer = { getInteractionAvailability: () => availability, getCurrentDesign: () => design } as never;
    const vanillaHandle = createVanillaWorkflowRenderer({
      container: vanillaContainer,
      workflow,
      scene: firstScene,
      designer,
      handlers,
      content: vanillaContent,
    });
    const vanillaProjection = projectWorkflowSceneToVanilla(firstScene);

    expect(react.context).toBe(delivery.context);
    expect(vue.context).toBe(delivery.context);
    expect(react.context.sourceStep).toBe(sourceStep);
    expect(vue.context.sourceStep).toBe(sourceStep);
    expect(react.shell).toEqual(vue.shell);
    expect(react.shell).toEqual({
      x: vanillaProjection.nodes[0]!.bounds.x,
      y: vanillaProjection.nodes[0]!.bounds.y,
      width: vanillaProjection.nodes[0]!.bounds.width,
      height: vanillaProjection.nodes[0]!.bounds.height,
    });

    await react.render(secondScene);
    await vue.render(secondScene);
    vanillaHandle.update({
      workflow,
      scene: secondScene,
      designer,
      handlers,
      renderers: {},
      content: vanillaContent,
    });
    await act(async () => react.root.unmount());
    vue.app.unmount();
    vanillaHandle.dispose();
    const secondContext = secondScene.nodes[0]!.content.delivery!.context;
    for (const signals of [reactSignals, vueSignals, vanillaSignals]) {
      expect(signals.map(signal => signal.phase)).toEqual(['mount', 'update', 'unmount']);
      expect(signals.map(signal => ({
        schemaVersion: signal.schemaVersion,
        key: signal.key,
        slot: signal.slot,
      }))).toEqual([
        { schemaVersion: 1, key: 'parity.card', slot: 'title' },
        { schemaVersion: 1, key: 'parity.card', slot: 'title' },
        { schemaVersion: 1, key: 'parity.card', slot: 'title' },
      ]);
      expect(signals[0]!.context).toBe(delivery.context);
      expect(signals[1]!.context).toBe(secondContext);
      expect(signals[2]!.context).toBe(secondContext);
    }
    expect(vueSignals).toEqual(reactSignals);
    expect(vanillaSignals).toEqual(reactSignals);
    for (let index = 0; index < reactSignals.length; index += 1) {
      expect(vueSignals[index]!.context).toBe(reactSignals[index]!.context);
      expect(vanillaSignals[index]!.context).toBe(reactSignals[index]!.context);
    }

    const reactDiagnostics: DesignerDiagnostic[] = [];
    const vueDiagnostics: DesignerDiagnostic[] = [];
    const vanillaDiagnostics: DesignerDiagnostic[] = [];
    const missingReact = await mountReactNode(firstScene, {}, diagnostic => reactDiagnostics.push(diagnostic));
    const missingVue = await mountVueNode(firstScene, {}, diagnostic => vueDiagnostics.push(diagnostic));
    const missingVanilla = createVanillaWorkflowRenderer({
      container: document.createElement('main'),
      workflow,
      scene: firstScene,
      designer,
      handlers: defineWorkflowInteractionHandlers({
        diagnostic: context => {
          if (context.diagnostic.code.startsWith('DESIGNER_CONTENT_')) {
            vanillaDiagnostics.push(context.diagnostic as DesignerDiagnostic);
          }
        },
      }),
      content: {},
    });
    await vi.waitFor(() => {
      expect(reactDiagnostics).toHaveLength(1);
      expect(vueDiagnostics).toHaveLength(1);
      expect(vanillaDiagnostics).toHaveLength(1);
    });
    expect(reactDiagnostics[0]).toEqual(vueDiagnostics[0]);
    expect(vanillaDiagnostics[0]).toEqual(reactDiagnostics[0]);
    expect(JSON.stringify(vanillaDiagnostics[0])).toBe(JSON.stringify(reactDiagnostics[0]));

    await act(async () => missingReact.root.unmount());
    missingVue.app.unmount();
    missingVanilla.dispose();
  });

  it('mounts capability actions without registered content and revokes them across every adapter', async () => {
    const profileWithoutRegisteredContent = Object.fromEntries(
      Object.entries(profile).filter(([key]) => key !== 'fallbackContentKey'),
    );
    const result = await compile({
      profile: profileWithoutRegisteredContent,
      workflow,
      design,
      registrations: [registration],
    } as never);
    expect(result.ok).toBe(true);
    const compiledScene = result.scene!;
    const actionDesignState = Object.freeze({
      workflowPath: Object.freeze(['content-preview']),
      nodeId: 'compiled-step',
      position: Object.freeze({ x: 24, y: 36 }),
      size: Object.freeze({ width: 260, height: 76 }),
    });
    const actionStyle = Object.freeze({ backgroundColor: '#123456' });
    const actionScene = {
      ...compiledScene,
      nodes: compiledScene.nodes.map(node => {
        const shapeless = { ...node };
        delete shapeless.shape;
        return node === compiledScene.nodes[0]
          ? { ...shapeless, designState: actionDesignState, style: actionStyle }
          : shapeless;
      }),
    };
    expect(actionScene.nodes[0]!.shape).toBeUndefined();
    expect(actionScene.nodes[0]!.content.delivery).toBeNull();

    const capability = 'workflow.inspect';
    const invoked = vi.fn();
    const failure = new Error('host action failed');
    const registry = createHostRegistrationRegistry<ContentContext>();
    const registered = registry.register({
      hostId: 'mounted-adapter-host',
      routeId: 'content-preview',
      protocolVersion: HOST_REGISTRATION_PROTOCOL_VERSION,
      adapter: {
        id: 'mounted-adapter',
        protocolVersion: HOST_REGISTRATION_PROTOCOL_VERSION,
        capabilities: [capability],
        handshake: async () => ({
          hostId: 'mounted-adapter-host',
          routeId: 'content-preview',
          adapterId: 'mounted-adapter',
          protocolVersion: HOST_REGISTRATION_PROTOCOL_VERSION,
        }),
      },
      businessActions: [
        {
          id: 'inspect',
          label: 'Inspect workflow',
          requiredCapability: capability,
          handler: invoked,
        },
        {
          id: 'fail',
          label: 'Fail workflow action',
          requiredCapability: capability,
          handler: () => {
            throw failure;
          },
        },
      ],
    });
    expect(registered.ok).toBe(true);
    if (!registered.ok) throw new Error(registered.diagnostic.code);
    const activated = await registry.activate({
      hostId: 'mounted-adapter-host',
      routeId: 'content-preview',
      adapterId: 'mounted-adapter',
      protocolVersion: HOST_REGISTRATION_PROTOCOL_VERSION,
    });
    expect(activated.ok).toBe(true);
    if (!activated.ok) throw new Error(activated.diagnostic.code);
    const lease = activated.lease;

    const reactError = vi.fn();
    const vueError = vi.fn();
    const vanillaError = vi.fn();
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    const react = await mountReactNode(actionScene, {}, undefined, lease, reactError);
    const vue = await mountVueNode(actionScene, {}, undefined, lease, vueError);
    const vanillaContainer = document.createElement('main');
    const designer = {
      getInteractionAvailability: () => availability,
      getCurrentDesign: () => design,
    } as never;
    const vanillaHandle = createVanillaWorkflowRenderer({
      container: vanillaContainer,
      workflow,
      scene: actionScene,
      designer,
      handlers: defineWorkflowInteractionHandlers({}),
      callbacks: { error: vanillaError },
      content: {},
      hostRegistration: lease,
    });

    const containers = [react.container, vue.container, vanillaContainer];
    const parents = containers.map(container => {
      const parent = document.createElement('section');
      parent.append(container);
      return parent;
    });
    const buttons = containers.map(container =>
      Array.from(container.querySelectorAll<HTMLButtonElement>(
        '[data-hexasync-business-actions] button',
      )));
    expect(buttons.map(items => items.map(button => button.textContent))).toEqual([
      ['Inspect workflow', 'Fail workflow action'],
      ['Inspect workflow', 'Fail workflow action'],
      ['Inspect workflow', 'Fail workflow action'],
    ]);
    for (const container of [react.container, vue.container]) {
      const fallbackContent = container.querySelector<HTMLElement>(
        '[data-hexasync-node-content]',
      );
      expect(fallbackContent?.style.position).toBe('');
      expect(fallbackContent?.style.overflow).toBe('hidden');
    }

    const bubbledDoubleClick = vi.fn();
    const bubbledKeydown = vi.fn();
    for (const parent of parents) {
      parent.addEventListener('dblclick', bubbledDoubleClick);
      parent.addEventListener('keydown', bubbledKeydown);
    }
    for (const [inspectButton] of buttons) {
      inspectButton!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      inspectButton!.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Enter' }));
      inspectButton!.click();
    }
    expect(bubbledDoubleClick).not.toHaveBeenCalled();
    expect(bubbledKeydown).not.toHaveBeenCalled();
    expect(invoked).toHaveBeenCalledTimes(3);
    const actionNode = actionScene.nodes[0]!;
    const width = actionNode.bounds.width;
    const height = actionNode.bounds.height;
    const expectedShape = {
      id: actionNode.classification.shapeId,
      kind: 'rectangle',
      geometry: {
        kind: 'polygon',
        points: [
          { x: 0, y: 0 },
          { x: width, y: 0 },
          { x: width, y: height },
          { x: 0, y: height },
        ],
      },
      contentSafeArea: { x: 0, y: 0, width, height },
      size: { width, height },
    };
    const expectedContext = {
      schemaVersion: 1,
      sourceStep: actionNode.sourceStep,
      classification: actionNode.classification,
      shape: expectedShape,
      presentation: {
        bounds: actionNode.bounds,
        contentSafeArea: expectedShape.contentSafeArea,
        accessibleName: actionNode.accessibleName,
        visualLabel: actionNode.visualLabel,
        ...(actionNode.style === undefined ? {} : { style: actionNode.style }),
      },
      ...(actionNode.designState === undefined ? {} : { designState: actionNode.designState }),
      workflowPath: actionNode.workflowPath,
      diagnostics: actionScene.diagnostics.filter(diagnostic =>
        diagnostic.routeId === undefined
        && diagnostic.sourceStepIdentity === actionNode.id
        && diagnostic.workflowPath.length === actionNode.workflowPath.length
        && diagnostic.workflowPath.every(
          (segment, index) => segment === actionNode.workflowPath[index],
        )),
    };
    for (const [contextValue] of invoked.mock.calls) {
      const context = contextValue as ContentContext;
      expect(context).toEqual(expectedContext);
      expect(context.sourceStep).toBe(actionNode.sourceStep);
      expect(context.classification).toBe(actionNode.classification);
      expect(context.shape).toEqual(expectedShape);
      expect(context.designState).toBe(actionNode.designState);
      expect(context.presentation.style).toBe(actionStyle);
      expect(Object.isFrozen(context)).toBe(true);
      expect(Object.isFrozen(context.shape)).toBe(true);
      expect(Object.isFrozen(context.shape.geometry)).toBe(true);
      if (context.shape.geometry.kind === 'polygon') {
        expect(Object.isFrozen(context.shape.geometry.points)).toBe(true);
        expect(context.shape.geometry.points.every(Object.isFrozen)).toBe(true);
      }
      expect(Object.isFrozen(context.shape.contentSafeArea)).toBe(true);
      expect(Object.isFrozen(context.shape.size)).toBe(true);
      expect(Object.isFrozen(context.presentation)).toBe(true);
      expect(Object.isFrozen(context.presentation.bounds)).toBe(true);
      expect(Object.isFrozen(context.workflowPath)).toBe(true);
      expect(Object.isFrozen(context.diagnostics)).toBe(true);
    }

    const deliveredResult = await compile({
      profile,
      workflow,
      design,
      registrations: [registration],
    } as never);
    expect(deliveredResult.ok).toBe(true);
    const deliveredScene = deliveredResult.scene!;
    const deliveredContext = deliveredScene.nodes[0]!.content.delivery!.context;
    const deliveredReactContent: ReactWorkflowContentRegistry = {
      'parity.card': {
        schemaVersion: 1,
        adapter: 'react',
        slots: { title: () => createElement('span', null, 'Registered React content') },
      },
    };
    const DeliveredVueTitle = defineComponent({
      setup: () => () => h('span', 'Registered Vue content'),
    });
    const deliveredVueContent: VueWorkflowContentRegistry = {
      'parity.card': {
        schemaVersion: 1,
        adapter: 'vue',
        slots: { title: DeliveredVueTitle },
      },
    };
    const deliveredVanillaContent: VanillaWorkflowContentRegistry = {
      'parity.card': {
        schemaVersion: 1,
        adapter: 'vanilla',
        slots: {
          title: ({ document: suppliedDocument }) => {
            const element = suppliedDocument.createElement('span');
            element.textContent = 'Registered vanilla content';
            return element;
          },
        },
      },
    };
    const deliveredReact = await mountReactNode(
      deliveredScene,
      deliveredReactContent,
      undefined,
      lease,
    );
    const deliveredVue = await mountVueNode(
      deliveredScene,
      deliveredVueContent,
      undefined,
      lease,
    );
    const deliveredVanillaContainer = document.createElement('main');
    const deliveredVanilla = createVanillaWorkflowRenderer({
      container: deliveredVanillaContainer,
      workflow,
      scene: deliveredScene,
      designer,
      handlers: defineWorkflowInteractionHandlers({}),
      content: deliveredVanillaContent,
      hostRegistration: lease,
    });
    for (const container of [
      deliveredReact.container,
      deliveredVue.container,
      deliveredVanillaContainer,
    ]) {
      const invocationIndex = invoked.mock.calls.length;
      const button = container.querySelector<HTMLButtonElement>(
        '[data-hexasync-business-actions] button',
      );
      expect(button?.textContent).toBe('Inspect workflow');
      button!.click();
      expect(invoked).toHaveBeenCalledTimes(invocationIndex + 1);
      expect(invoked.mock.calls[invocationIndex]![0]).toBe(deliveredContext);
    }
    await act(async () => deliveredReact.root.unmount());
    deliveredVue.app.unmount();
    deliveredVanilla.dispose();

    for (const [, failButton] of buttons) failButton!.click();
    await vi.waitFor(() => {
      expect(reactError).toHaveBeenCalledWith(failure);
      expect(vueError).toHaveBeenCalledWith(failure);
      expect(vanillaError).toHaveBeenCalledOnce();
    });
    expect((vanillaError.mock.calls[0]![0] as Row).error).toMatchObject({
      cause: failure,
    });

    registered.registration.dispose();
    await react.render(actionScene);
    await vue.render(actionScene);
    await vi.waitFor(() => {
      for (const container of containers) {
        expect(container.querySelector('[data-hexasync-business-actions]')).toBeNull();
      }
    });

    await act(async () => react.root.unmount());
    vue.app.unmount();
    vanillaHandle.dispose();
    lease.dispose();
    registry.dispose();
  });
});

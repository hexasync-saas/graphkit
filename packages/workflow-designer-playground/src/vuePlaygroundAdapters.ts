/** The Vue playground renderer adapters: the only playground module that imports Vue. */
import type {
  WorkflowStep,
  WorkflowDesignerFacade,
} from '@beehexa/workflow-designer-core';
import {
  createApp,
  defineComponent,
  h,
  nextTick,
  type App,
  type Component,
  type Slots,
} from 'vue';
import {
  VueWorkflowRenderer,
  type VueWorkflowRendererProps,
} from '@beehexa/workflow-designer-vue';
import type {
  PlaygroundParityPaneMountInput,
  PlaygroundParityRendererAdapter,
  PlaygroundParityRendererBridge,
  PlaygroundRendererAdapter,
  PlaygroundRendererMountInput,
} from './playgroundSession.js';
import {
  applyParityViewport,
  createIdempotentMountHandle,
  createParityInteractionHandlers,
} from './rendererAdapterSupport.js';

export interface VuePlaygroundRendererAdapterOptions<
  TStep extends WorkflowStep = WorkflowStep,
> {
  readonly props: Omit<VueWorkflowRendererProps<TStep>, 'workflow' | 'scene'>;
  readonly attrs?: Readonly<Record<string, unknown>>;
  readonly slots?: Slots;
  readonly onGetDesigner?: (designer: WorkflowDesignerFacade) => unknown;
  readonly configureApp?: (app: App<Element>) => void;
}

export const createVuePlaygroundRendererAdapter = <
  TStep extends WorkflowStep = WorkflowStep,
>(
  options: VuePlaygroundRendererAdapterOptions<TStep>,
): PlaygroundRendererAdapter<TStep> => Object.freeze({
  mode: 'vue' as const,
  mount: async (input: PlaygroundRendererMountInput<TStep>) => {
    const noMountFailure = Symbol('no-vue-mount-failure');
    let mountFailure: unknown = noMountFailure;
    const attrsListener = options.attrs?.onGetDesigner;
    const getDesignerListeners: unknown[] = [];
    if (typeof attrsListener === 'function') {
      getDesignerListeners.push(attrsListener);
    } else if (Array.isArray(attrsListener)) {
      for (const listener of attrsListener) {
        if (typeof listener === 'function') getDesignerListeners.push(listener);
      }
    }
    if (options.onGetDesigner !== undefined) {
      getDesignerListeners.push(options.onGetDesigner);
    }
    const onGetDesigner = getDesignerListeners.length === 0
      ? undefined
      : getDesignerListeners.length === 1
        ? getDesignerListeners[0]
        : Object.freeze(getDesignerListeners);
    const rootComponent = defineComponent({
      name: 'PlaygroundVueWorkflowRendererMount',
      setup: () => () => h(VueWorkflowRenderer as Component, {
        ...options.attrs,
        ...options.props,
        workflow: input.state.workflow,
        scene: input.scene,
        onGetDesigner,
      }, options.slots),
    });
    const app = createApp(rootComponent);
    const handle = createIdempotentMountHandle(() => app.unmount());
    try {
      options.configureApp?.(app);
      const hostErrorHandler = app.config.errorHandler;
      app.config.errorHandler = (error, instance, info) => {
        if (mountFailure === noMountFailure) mountFailure = error;
        try {
          hostErrorHandler?.(error, instance, info);
        } catch (cause) {
          if (mountFailure === noMountFailure) mountFailure = cause;
        }
      };
      app.mount(input.container);
      await nextTick();
      if (mountFailure !== noMountFailure) throw mountFailure;
      return handle;
    } catch (cause) {
      try {
        handle.dispose();
      } catch {
        // Preserve the mount failure that determines the transactional activation result.
      }
      throw cause;
    }
  },
});


export interface VuePlaygroundParityRendererAdapterOptions<
  TStep extends WorkflowStep = WorkflowStep,
> extends VuePlaygroundRendererAdapterOptions<TStep> {
  readonly parity: PlaygroundParityRendererBridge<TStep>;
}

export const createVuePlaygroundParityRendererAdapter = <
  TStep extends WorkflowStep = WorkflowStep,
>(
  options: VuePlaygroundParityRendererAdapterOptions<TStep>,
): PlaygroundParityRendererAdapter<TStep> => {
  const { parity, ...rendererOptions } = options;
  return Object.freeze({
    mode: 'vue' as const,
    mount: async (input: PlaygroundParityPaneMountInput<TStep>) => {
      await applyParityViewport(input, parity);
      const adapter = createVuePlaygroundRendererAdapter({
        ...rendererOptions,
        props: {
          ...rendererOptions.props,
          handlers: createParityInteractionHandlers(
            rendererOptions.props.handlers,
            input,
            parity,
          ),
        },
      });
      return adapter.mount(input);
    },
  });
};

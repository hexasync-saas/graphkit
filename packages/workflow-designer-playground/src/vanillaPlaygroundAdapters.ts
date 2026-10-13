/** The vanilla playground renderer adapters: framework-free. */
import type {
  WorkflowStep,
} from '@beehexa/workflow-designer-core';
import {
  createVanillaWorkflowRenderer,
  type VanillaWorkflowRendererOptions,
} from '@beehexa/workflow-designer-vanilla';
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

export type VanillaPlaygroundRendererAdapterOptions<
  TStep extends WorkflowStep = WorkflowStep,
> = Omit<
  VanillaWorkflowRendererOptions<TStep>,
  'container' | 'document' | 'workflow' | 'scene'
>;

export const createVanillaPlaygroundRendererAdapter = <
  TStep extends WorkflowStep = WorkflowStep,
>(
  options: VanillaPlaygroundRendererAdapterOptions<TStep>,
): PlaygroundRendererAdapter<TStep> => Object.freeze({
  mode: 'vanilla' as const,
  mount: (input: PlaygroundRendererMountInput<TStep>) => {
    const renderer = createVanillaWorkflowRenderer({
      ...options,
      container: input.container,
      document: input.container.ownerDocument,
      workflow: input.state.workflow,
      scene: input.scene,
    });
    return createIdempotentMountHandle(renderer.dispose);
  },
});


export type VanillaPlaygroundParityRendererAdapterOptions<
  TStep extends WorkflowStep = WorkflowStep,
> = VanillaPlaygroundRendererAdapterOptions<TStep> & Readonly<{
  readonly parity: PlaygroundParityRendererBridge<TStep>;
}>;

export const createVanillaPlaygroundParityRendererAdapter = <
  TStep extends WorkflowStep = WorkflowStep,
>(
  options: VanillaPlaygroundParityRendererAdapterOptions<TStep>,
): PlaygroundParityRendererAdapter<TStep> => {
  const { parity, ...rendererOptions } = options;
  return Object.freeze({
    mode: 'vanilla' as const,
    mount: async (input: PlaygroundParityPaneMountInput<TStep>) => {
      await applyParityViewport(input, parity);
      const adapter = createVanillaPlaygroundRendererAdapter({
        ...rendererOptions,
        handlers: createParityInteractionHandlers(rendererOptions.handlers, input, parity),
      });
      return adapter.mount(input);
    },
  });
};

/**
 * Framework-free helpers shared by the per-framework playground adapters and the session. Internal: no
 * public entry re-exports this module.
 */
import type {
  WorkflowInteractionHandlers,
  WorkflowInteractionContextMap,
  WorkflowInteractionKind,
  WorkflowStep,
} from '@beehexa/workflow-designer-core';
import type {
  PlaygroundParityPaneMountInput,
  PlaygroundParityRendererBridge,
  PlaygroundRendererMountHandle,
} from './playgroundSession.js';

export const createIdempotentMountHandle = (disposeMount: () => void): PlaygroundRendererMountHandle => {
  let disposed = false;
  return Object.freeze({
    dispose: () => {
      if (disposed) return;
      disposed = true;
      disposeMount();
    },
  });
};

const PLAYGROUND_PARITY_SHARED_INTERACTIONS = Object.freeze([
  'nodeClick',
  'nodeDoubleClick',
  'nodeDrag',
  'nodeResize',
  'edgeClick',
  'designChange',
] as const satisfies readonly WorkflowInteractionKind[]);

export const createParityInteractionHandlers = <TStep extends WorkflowStep>(
  handlers: WorkflowInteractionHandlers,
  input: PlaygroundParityPaneMountInput<TStep>,
  bridge: PlaygroundParityRendererBridge<TStep>,
): WorkflowInteractionHandlers => {
  const copied: Partial<Record<
    WorkflowInteractionKind,
    (context: WorkflowInteractionContextMap<TStep>[WorkflowInteractionKind]) => unknown
  >> = {};
  for (const kind of [
    'ready',
    'nodeClick',
    'nodeDoubleClick',
    'nodeDrag',
    'nodeResize',
    'edgeClick',
    'designChange',
    'diagnostic',
    'error',
  ] as const satisfies readonly WorkflowInteractionKind[]) {
    const descriptor = Object.getOwnPropertyDescriptor(handlers, kind);
    if (descriptor === undefined || !('value' in descriptor) || typeof descriptor.value !== 'function') {
      continue;
    }
    const handler = descriptor.value as (
      context: WorkflowInteractionContextMap<TStep>[WorkflowInteractionKind],
    ) => unknown;
    if (!PLAYGROUND_PARITY_SHARED_INTERACTIONS.includes(
      kind as (typeof PLAYGROUND_PARITY_SHARED_INTERACTIONS)[number],
    )) {
      copied[kind] = handler;
      continue;
    }
    copied[kind] = async context => {
      const result = await handler.call(undefined, context);
      const next = await bridge.resolveSharedSnapshot(Object.freeze({
        mode: input.mode,
        kind,
        context,
        state: input.state,
        scene: input.scene,
        viewportTarget: input.state.viewportTarget,
      }));
      if (next !== null) await input.updateSharedSnapshot(next);
      return result;
    };
  }
  return Object.freeze(copied) as WorkflowInteractionHandlers;
};

export const applyParityViewport = async <TStep extends WorkflowStep>(
  input: PlaygroundParityPaneMountInput<TStep>,
  bridge: PlaygroundParityRendererBridge<TStep>,
): Promise<void> => {
  await bridge.applyCanonicalViewport(Object.freeze({
    mode: input.mode,
    container: input.container,
    viewportTarget: input.state.viewportTarget,
    dimensions: input.dimensions,
    environment: input.environment,
  }));
};

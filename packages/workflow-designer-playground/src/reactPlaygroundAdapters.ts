/** The React playground renderer adapters: the only playground module that imports React. */
import type {
  WorkflowStep,
  WorkflowDesignerFacade,
} from '@beehexa/workflow-designer-core';
import {
  Component as ReactComponent,
  createElement,
  type ComponentType,
  type ReactNode,
} from 'react';
import {
  createRoot,
} from 'react-dom/client';
import {
  ReactWorkflowRenderer,
  type ReactWorkflowRendererProps,
} from '@beehexa/workflow-designer-react';
import type {
  PlaygroundParityPaneMountInput,
  PlaygroundParityRendererAdapter,
  PlaygroundParityRendererBridge,
  PlaygroundRendererAdapter,
  PlaygroundRendererMountHandle,
  PlaygroundRendererMountInput,
} from './playgroundSession.js';
import {
  applyParityViewport,
  createIdempotentMountHandle,
  createParityInteractionHandlers,
} from './rendererAdapterSupport.js';

interface ReactPlaygroundMountBoundaryProps {
  readonly children?: ReactNode;
  readonly onFailure: (error: Error) => void;
}

interface ReactPlaygroundMountBoundaryState {
  readonly failed: boolean;
}

class ReactPlaygroundMountBoundary extends ReactComponent<
  ReactPlaygroundMountBoundaryProps,
  ReactPlaygroundMountBoundaryState
> {
  public state: ReactPlaygroundMountBoundaryState = { failed: false };

  public static getDerivedStateFromError(): ReactPlaygroundMountBoundaryState {
    return { failed: true };
  }

  public componentDidCatch(error: Error): void {
    this.props.onFailure(error);
  }

  public render(): ReactNode {
    return this.state.failed ? null : this.props.children;
  }
}

export type ReactPlaygroundRendererAdapterOptions<TStep extends WorkflowStep = WorkflowStep> =
  Omit<ReactWorkflowRendererProps<TStep>, 'workflow' | 'scene'>
  & Readonly<{
    readonly wrapRenderer?: (renderer: ReactNode) => ReactNode;
  }>;

export const createReactPlaygroundRendererAdapter = <
  TStep extends WorkflowStep = WorkflowStep,
>(
  options: ReactPlaygroundRendererAdapterOptions<TStep>,
): PlaygroundRendererAdapter<TStep> => {
  const { wrapRenderer, ...rendererOptions } = options;
  return Object.freeze({
    mode: 'react' as const,
    mount: (input: PlaygroundRendererMountInput<TStep>) => {
      const root = createRoot(input.container);
      const handle = createIdempotentMountHandle(() => root.unmount());
      return new Promise<PlaygroundRendererMountHandle>((resolve, reject) => {
        let settled = false;
        let readinessQueued = false;
        const fail = (error: Error): void => {
          if (settled) return;
          settled = true;
          queueMicrotask(() => {
            try {
              handle.dispose();
            } catch {
              // Reject with the renderer failure rather than leaking a secondary unmount failure.
            }
            reject(error);
          });
        };
        const onReady = (designer: WorkflowDesignerFacade): void => {
          let readiness: unknown;
          try {
            readiness = rendererOptions.onReady?.(designer) as unknown;
          } catch (cause) {
            fail(cause instanceof Error ? cause : new Error(String(cause)));
            return;
          }
          void Promise.resolve(readiness).then(
            () => {
              if (settled || readinessQueued) return;
              readinessQueued = true;
              queueMicrotask(() => {
                if (settled) return;
                settled = true;
                resolve(handle);
              });
            },
            cause => {
              fail(cause instanceof Error ? cause : new Error(String(cause)));
            },
          );
        };
        const Renderer = ReactWorkflowRenderer as ComponentType<ReactWorkflowRendererProps<TStep>>;
        try {
          const renderer = createElement(Renderer, {
            ...rendererOptions,
            workflow: input.state.workflow,
            scene: input.scene,
            onReady,
          });
          root.render(createElement(
            ReactPlaygroundMountBoundary,
            { onFailure: fail },
            wrapRenderer === undefined ? renderer : wrapRenderer(renderer),
          ));
        } catch (cause) {
          fail(cause instanceof Error ? cause : new Error(String(cause)));
        }
      });
    },
  });
};

export type ReactPlaygroundParityRendererAdapterOptions<
  TStep extends WorkflowStep = WorkflowStep,
> = ReactPlaygroundRendererAdapterOptions<TStep> & Readonly<{
  readonly parity: PlaygroundParityRendererBridge<TStep>;
}>;

export const createReactPlaygroundParityRendererAdapter = <
  TStep extends WorkflowStep = WorkflowStep,
>(
  options: ReactPlaygroundParityRendererAdapterOptions<TStep>,
): PlaygroundParityRendererAdapter<TStep> => {
  const { parity, ...rendererOptions } = options;
  return Object.freeze({
    mode: 'react' as const,
    mount: async (input: PlaygroundParityPaneMountInput<TStep>) => {
      await applyParityViewport(input, parity);
      const adapter = createReactPlaygroundRendererAdapter({
        ...rendererOptions,
        handlers: createParityInteractionHandlers(rendererOptions.handlers, input, parity),
      });
      return adapter.mount(input);
    },
  });
};

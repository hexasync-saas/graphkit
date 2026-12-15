import { createApp, defineComponent, h, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import { createElement, useEffect, useRef } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { createWorkflowCanvas, type WorkflowCanvas, type WorkflowCanvasGraph, type WorkflowCanvasOptions } from '@beehexa/graphkit';

export interface FrameworkCanvasHost {
  readonly ready: Promise<void>;
  /** Playground-only access to the owned canvas; undefined before ready and after dispose. */
  readonly canvas: WorkflowCanvas | undefined;
  update(graph: WorkflowCanvasGraph): Promise<void>;
  dispose(): Promise<void>;
}

/** The JavaScript host owns its canvas directly. */
export function mountJavaScriptHost(container: HTMLElement, graph: WorkflowCanvasGraph, options: WorkflowCanvasOptions): FrameworkCanvasHost {
  const canvas = createWorkflowCanvas(container, graph, options);
  let current: WorkflowCanvas | undefined = canvas;
  return { ready: Promise.resolve(), get canvas() { return current; }, update: async (next) => { canvas.setGraph(next); }, dispose: async () => { current = undefined; canvas.destroy(); } };
}

/** Vue owns canvas creation, graph updates and cleanup through component lifecycle hooks. */
export function mountVueHost(container: HTMLElement, initial: WorkflowCanvasGraph, options: WorkflowCanvasOptions): FrameworkCanvasHost {
  let canvas: WorkflowCanvas | undefined;
  let disposed = false;
  let cleanupFailed = false;
  let cleanupError: unknown;
  let resolveReady!: () => void;
  let rejectReady!: (error: unknown) => void;
  const ready = new Promise<void>((resolve, reject) => { resolveReady = resolve; rejectReady = reject; });
  const Component = defineComponent({
    setup() {
      const element = ref<HTMLElement>();
      onMounted(() => {
        try { if (!element.value) throw new Error('Vue canvas container is missing.'); canvas = createWorkflowCanvas(element.value, initial, options); resolveReady(); }
        catch (error) { rejectReady(error); }
      });
      onBeforeUnmount(() => {
        try { canvas?.destroy(); } catch (error) { cleanupFailed = true; cleanupError = error; }
        finally { canvas = undefined; }
      });
      return () => h('div', { ref: element, class: 'framework-canvas-body' });
    },
  });
  const app = createApp(Component);
  app.mount(container);
  return { ready, get canvas() { return canvas; }, update: async (next) => { await ready; if (disposed || !canvas) throw new Error('Vue canvas is unmounted.'); canvas.setGraph(next); await nextTick(); }, dispose: async () => {
    if (!disposed) { disposed = true; app.unmount(); }
    if (cleanupFailed) throw cleanupError;
  } };
}

/** React owns its canvas; deferred work keeps nested React renderer roots out of React's commit phase. */
export function mountReactHost(container: HTMLElement, initial: WorkflowCanvasGraph, options: WorkflowCanvasOptions): FrameworkCanvasHost {
  let resolveReady!: () => void;
  let rejectReady!: (error: unknown) => void;
  const ready = new Promise<void>((resolve, reject) => { resolveReady = resolve; rejectReady = reject; });
  const root = createRoot(container);
  let cleanup: Promise<void> = Promise.resolve();
  let disposed = false;
  let canvas: WorkflowCanvas | null = null;
  function Component() {
    const element = useRef<HTMLDivElement>(null);
    useEffect(() => {
      let cancelled = false;
      queueMicrotask(() => {
        if (cancelled) return;
        try { if (!element.current) throw new Error('React canvas container is missing.'); canvas = createWorkflowCanvas(element.current, initial, options); resolveReady(); }
        catch (error) { rejectReady(error); }
      });
      return () => {
        cancelled = true;
        const owned = canvas;
        canvas = null;
        if (owned) cleanup = new Promise<void>((resolve, reject) => { queueMicrotask(() => { try { owned.destroy(); resolve(); } catch (error) { reject(error); } }); });
        else rejectReady(new Error('React canvas was unmounted before it became ready.'));
      };
    }, []);
    return createElement('div', { ref: element, className: 'framework-canvas-body' });
  }
  flushSync(() => root.render(createElement(Component)));
  return { ready, get canvas() { return canvas ?? undefined; }, update: async (next) => { await ready; if (disposed || !canvas) throw new Error('React canvas is unmounted.'); canvas.setGraph(next); }, dispose: () => { if (!disposed) { disposed = true; root.unmount(); } return cleanup; } };
}

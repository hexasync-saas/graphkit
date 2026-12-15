import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type HTMLAttributes } from 'react';
import { createWorkflowCanvas, type WorkflowCanvas, type WorkflowCanvasGraph, type WorkflowCanvasOptions } from '@beehexa/graphkit';

export interface GraphkitCanvasProps extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
  /** The initial graph. A new `graph` object later is applied with `canvas.setGraph`, which keeps the viewport. */
  readonly graph: WorkflowCanvasGraph;
  /** Read once, when the canvas is created. Change them later through the handle's setters, or remount with a new `key`. */
  readonly options?: WorkflowCanvasOptions;
}

/**
 * Mounts a graphkit canvas into its own `<div>` and releases it on unmount. The `ref` receives the canvas handle once
 * the canvas exists (`null` before and after); a callback ref or state setter (`ref={setCanvas}`) re-renders the host
 * when it arrives. Other props (`className`, `style`, `aria-*`) go to the `<div>`; give it an explicit height.
 *
 * The canvas is created, updated and destroyed in a microtask after React commits, never inside React's commit, so
 * renderers built with `createReactRenderer` can render their own roots synchronously. If creating the canvas
 * throws, the error is thrown during the next render, where an error boundary can catch it.
 */
export const GraphkitCanvas = forwardRef<WorkflowCanvas | null, GraphkitCanvasProps>(function GraphkitCanvas({ graph, options, ...attributes }, ref) {
  const element = useRef<HTMLDivElement>(null);
  const latest = useRef({ graph, options });
  const applied = useRef<WorkflowCanvasGraph | undefined>(undefined);
  const [canvas, setCanvas] = useState<WorkflowCanvas | null>(null);
  const [failure, setFailure] = useState<{ readonly error: unknown } | null>(null);
  if (failure) throw failure.error;

  // The ref holds `null` until the canvas exists; React types the handle as non-null.
  useImperativeHandle(ref, () => canvas as WorkflowCanvas, [canvas]);

  useEffect(() => { latest.current = { graph, options }; });

  useEffect(() => {
    let active = true; let owned: WorkflowCanvas | undefined;
    queueMicrotask(() => {
      if (!active) return;
      try {
        const { graph: initial, options: initialOptions } = latest.current;
        owned = createWorkflowCanvas(element.current!, initial, initialOptions);
        applied.current = initial; setCanvas(owned);
      } catch (error) { setFailure({ error }); }
    });
    return () => {
      active = false;
      const created = owned; owned = undefined;
      if (!created) return;
      setCanvas(null);
      queueMicrotask(() => created.destroy());
    };
  }, []);

  useEffect(() => {
    if (!canvas) return;
    let active = true;
    queueMicrotask(() => {
      if (!active || graph === applied.current) return;
      applied.current = graph; canvas.setGraph(graph);
    });
    return () => { active = false; };
  }, [canvas, graph]);

  return <div ref={element} {...attributes} />;
});

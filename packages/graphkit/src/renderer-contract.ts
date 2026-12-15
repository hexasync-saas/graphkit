import type { WorkflowCanvasRendererContext } from './canvas.js';
import type { WorkflowRendererContext, WorkflowRendererFactory, WorkflowRendererInstance } from './renderer-registry.js';

/**
 * The renderer contract every binding implements: `mount(element, context)` draws into `element`, which the canvas
 * owns, and returns `{ update(context), dispose() }`. `update` receives each newer context (the canvas never passes an
 * older one); `dispose` removes everything the renderer added and is called once. A renderer never moves, replaces or
 * restyles `element` itself.
 *
 * Register one with `createWorkflowRendererRegistry().register(kind, type, mount)` and pass the registry as the
 * canvas `renderers` option. This is the same shape as `WorkflowRendererFactory`.
 */
export type WorkflowRendererMount<C extends WorkflowRendererContext = WorkflowCanvasRendererContext> = WorkflowRendererFactory<C>;
export type WorkflowRendererMounted<C extends WorkflowRendererContext = WorkflowCanvasRendererContext> = WorkflowRendererInstance<C>;

/** What a framework-free renderer draws for one context, and how it reacts to the next. */
export interface WorkflowDomRendererView<C> {
  /** The root node the renderer appended. */
  readonly node: Node;
  /** Apply a newer context in place. Without it the view is drawn again and replaced. */
  update?(context: C): void;
  /** Release anything beyond the node itself, such as listeners on other elements. */
  dispose?(): void;
}

/**
 * Core's framework-free renderer: `draw(context, document)` returns the DOM to show, which is appended to the element.
 * On `update` the view updates itself when it can, otherwise it is drawn again and replaces the old node. `dispose`
 * removes the node; later calls do nothing.
 */
export function createWorkflowDomRenderer<C extends WorkflowRendererContext = WorkflowCanvasRendererContext>(draw: (context: C, document: Document) => WorkflowDomRendererView<C> | Node): WorkflowRendererMount<C> {
  const viewOf = (drawn: WorkflowDomRendererView<C> | Node): WorkflowDomRendererView<C> => 'nodeType' in drawn && typeof (drawn as Node).nodeType === 'number' ? { node: drawn as Node } : drawn as WorkflowDomRendererView<C>;
  return (element, context) => {
    const doc = element.ownerDocument;
    let view = viewOf(draw(context, doc)); let disposed = false;
    element.append(view.node);
    return {
      update(next) {
        if (disposed) return;
        if (view.update) { view.update(next); return; }
        const fresh = viewOf(draw(next, doc));
        view.dispose?.();
        if (view.node.parentNode === element) element.replaceChild(fresh.node, view.node); else element.append(fresh.node);
        view = fresh;
      },
      dispose() {
        if (disposed) return; disposed = true;
        view.dispose?.();
        if (view.node.parentNode === element) element.removeChild(view.node);
      },
    };
  };
}

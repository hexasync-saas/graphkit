import { h, render, type AppContext, type Component } from 'vue';
import type { WorkflowCanvasRendererContext, WorkflowRendererContext, WorkflowRendererMount } from '@beehexa/graphkit';

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

export interface VueRendererOptions {
  /**
   * The application whose `provide`s, global components, directives and plugins the rendered component sees, for
   * example `getCurrentInstance()!.appContext` or `app._context`. Without it the component renders on its own.
   */
  readonly appContext?: AppContext | null;
}

/** The props a renderer component receives: the newest renderer context. */
export interface VueRendererProps<C extends WorkflowRendererContext = WorkflowCanvasRendererContext> {
  readonly context: C;
}

/**
 * Adapts a Vue component to the graphkit renderer contract (`mount(element, context) → { update, dispose }`). Register
 * the result for any kind: `registry.register('node' | 'edge' | 'edge-label' | 'handle', type, createVueRenderer(Card))`.
 *
 * The component receives one prop, `context`. It renders inside the element the canvas hands out, in the SVG
 * namespace when that element is SVG (edges and edge labels), and is patched in place on each update. Its
 * `context.commands` always reach the newest context, and do nothing once the renderer is disposed, so a handler a
 * detached element still holds cannot drive the canvas.
 */
export function createVueRenderer<C extends WorkflowRendererContext = WorkflowCanvasRendererContext>(component: Component, options: VueRendererOptions = {}): WorkflowRendererMount<C> {
  return (element, context) => {
    const namespace = element.namespaceURI === SVG_NAMESPACE ? 'svg' : undefined;
    const live = createLiveContext(context);
    const draw = (current: C | null) => {
      const vnode = current ? h(component, { context: current }) : null;
      if (vnode) vnode.appContext = options.appContext ?? null;
      render(vnode, element, namespace);
    };
    draw(live.current());
    let disposed = false;
    return {
      update(next) { if (!disposed) draw(live.update(next)); },
      dispose() { if (disposed) return; disposed = true; live.dispose(); draw(null); },
    };
  };
}

/**
 * The context a framework component sees. `commands` is one stable object whose functions call the newest context's
 * commands, and do nothing after `dispose`.
 */
function createLiveContext<C extends WorkflowRendererContext>(initial: C) {
  let latest = initial; let disposed = false;
  const forwarders = new Map<PropertyKey, (...args: unknown[]) => unknown>();
  const target = () => latest.commands as Record<PropertyKey, unknown>;
  const forward = (key: PropertyKey) => {
    let forwarder = forwarders.get(key);
    if (!forwarder) {
      forwarder = (...args) => {
        if (disposed) return undefined;
        const command = target()[key];
        return typeof command === 'function' ? Reflect.apply(command, latest.commands, args) : undefined;
      };
      forwarders.set(key, forwarder);
    }
    return forwarder;
  };
  const commands = new Proxy({}, {
    get: (_, key) => { const value = target()[key]; return typeof value === 'function' ? forward(key) : value; },
    has: (_, key) => key in target(),
  });
  const wrap = (context: C): C => (typeof context.commands === 'object' && context.commands !== null ? { ...context, commands } : context);
  let current = wrap(initial);
  return {
    current: () => current,
    update(next: C): C { latest = next; current = wrap(next); return current; },
    dispose() { disposed = true; },
  };
}

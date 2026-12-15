import type { ComponentType } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import type { WorkflowCanvasRendererContext, WorkflowRendererContext, WorkflowRendererMount } from '@beehexa/graphkit';

/** The props a renderer component receives: the newest renderer context. */
export interface ReactRendererProps<C extends WorkflowRendererContext = WorkflowCanvasRendererContext> {
  readonly context: C;
}

/**
 * Adapts a React component to the graphkit renderer contract (`mount(element, context) → { update, dispose }`).
 * Register the result for any kind: `registry.register('node' | 'edge' | 'edge-label' | 'handle', type,
 * createReactRenderer(Card))`.
 *
 * Each mount is its own React root inside the element the canvas hands out (SVG for edges and edge labels), rendered
 * synchronously so the canvas measures the drawn content. The component receives one prop, `context`. Its
 * `context.commands` always reach the newest context, and do nothing once the renderer is disposed, so a callback that
 * outlives the component cannot drive the canvas. Being a separate root, the component does not see the context
 * providers around `GraphkitCanvas`; wrap it in the providers it needs.
 */
export function createReactRenderer<C extends WorkflowRendererContext = WorkflowCanvasRendererContext>(Component: ComponentType<ReactRendererProps<C>>): WorkflowRendererMount<C> {
  return (element, context) => {
    const live = createLiveContext(context);
    const root = createRoot(element);
    const draw = (current: C) => { flushSync(() => root.render(<Component context={current} />)); };
    draw(live.current());
    let disposed = false;
    return {
      update(next) { if (!disposed) draw(live.update(next)); },
      dispose() { if (disposed) return; disposed = true; live.dispose(); root.unmount(); },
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

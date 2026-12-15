import { createApp, defineComponent, h, nextTick, ref, shallowRef } from 'vue';
import { createElement, useState } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import type { WorkflowRendererContext, WorkflowRendererFactory } from '@beehexa/graphkit';

const cardStyle = { display: 'flex', alignItems: 'center', gap: 'var(--bh-space-100)', color: 'var(--bh-diagram-node-title)' };
const buttonStyle = { color: 'var(--bh-color-text)', background: 'var(--bh-color-surface)', border: 'var(--bh-border-width-default) solid var(--bh-color-border)', borderRadius: 'var(--bh-radius-100)' };

/** Each framework owns only its content; the vanilla canvas owns the container. */
export function createVueNodeRenderer<C extends WorkflowRendererContext>(labelOf: (context: C) => string): WorkflowRendererFactory<C> {
  return (container, context) => {
    const label = shallowRef(labelOf(context));
    const Card = defineComponent({
      setup() {
        const count = ref(0);
        return () => h('div', { style: cardStyle, 'data-framework-card': 'vue' }, [
          h('span', { 'data-label': '' }, label.value),
          h('button', { type: 'button', style: buttonStyle, onPointerdown: (event: PointerEvent) => event.stopPropagation(), onClick: (event: MouseEvent) => { event.stopPropagation(); count.value++; } }, `Count: ${count.value}`),
        ]);
      },
    });
    const app = createApp(Card);
    app.mount(container);
    return { update(next) { label.value = labelOf(next); }, dispose() { app.unmount(); } };
  };
}

export function createReactNodeRenderer<C extends WorkflowRendererContext>(labelOf: (context: C) => string): WorkflowRendererFactory<C> {
  return (container, context) => {
    const root = createRoot(container);
    function Card({ label }: { label: string }) {
      const [count, setCount] = useState(0);
      return createElement('div', { style: cardStyle, 'data-framework-card': 'react' },
        createElement('span', { 'data-label': '' }, label),
        createElement('button', { type: 'button', style: buttonStyle, onPointerDown: (event) => event.stopPropagation(), onClick: (event) => { event.stopPropagation(); setCount((value) => value + 1); } }, `Count: ${count}`));
    }
    const render = (next: C) => flushSync(() => root.render(createElement(Card, { label: labelOf(next) })));
    render(context);
    return { update: render, dispose() { flushSync(() => root.unmount()); } };
  };
}

/** A custom SVG edge receives the current route geometry from the canvas. */
export function createVueEdgeRenderer<C extends WorkflowRendererContext<unknown, { x: number; y: number; path?: string }>>(labelOf: (context: C) => string): WorkflowRendererFactory<C> {
  return (container, context) => {
    const current = shallowRef(context);
    const Edge = defineComponent({ setup: () => () => h('g', { 'data-framework-edge': 'vue' }, [
      h('path', { d: current.value.geometry.path ?? '', fill: 'none', stroke: 'var(--bh-diagram-edge)', 'stroke-width': 2 }),
      h('text', { x: current.value.geometry.x, y: current.value.geometry.y - 8, 'text-anchor': 'middle', fill: 'var(--bh-diagram-edge-label-text)', 'data-edge-text': '' }, labelOf(current.value)),
    ]) });
    const app = createApp(Edge); app.mount(container);
    return { update(next) { current.value = next; }, dispose() { app.unmount(); } };
  };
}

export function createReactEdgeRenderer<C extends WorkflowRendererContext<unknown, { x: number; y: number; path?: string }>>(labelOf: (context: C) => string): WorkflowRendererFactory<C> {
  return (container, context) => {
    const root = createRoot(container);
    const render = (next: C) => flushSync(() => root.render(createElement('g', { 'data-framework-edge': 'react' },
      createElement('path', { d: next.geometry.path ?? '', fill: 'none', stroke: 'var(--bh-diagram-edge)', strokeWidth: 2 }),
      createElement('text', { x: next.geometry.x, y: next.geometry.y - 8, textAnchor: 'middle', fill: 'var(--bh-diagram-edge-label-text)', 'data-edge-text': '' }, labelOf(next)))));
    render(context);
    return { update: render, dispose() { flushSync(() => root.unmount()); } };
  };
}

/** Changing a handle's visible size asks the canvas to remeasure it. */
export function createVueHandleRenderer<C extends WorkflowRendererContext<unknown, unknown, { requestMeasurement(): void }>>(): WorkflowRendererFactory<C> {
  return (container, context) => {
    const current = shallowRef(context);
    let disposed = false;
    const Handle = defineComponent({ setup() {
      const expanded = ref(false);
      return () => h('button', { type: 'button', style: buttonStyle, 'data-framework-handle': 'vue', onClick: (event: MouseEvent) => { event.stopPropagation(); expanded.value = !expanded.value; void nextTick(() => { if (!disposed) current.value.commands.requestMeasurement(); }); } }, expanded.value ? 'Wide port' : 'Port');
    } });
    const app = createApp(Handle); app.mount(container);
    return { update(next) { current.value = next; }, dispose() { disposed = true; app.unmount(); } };
  };
}

export function createReactHandleRenderer<C extends WorkflowRendererContext<unknown, unknown, { requestMeasurement(): void }>>(): WorkflowRendererFactory<C> {
  return (container, context) => {
    const root = createRoot(container);
    function Handle({ value }: { value: C }) {
      const [expanded, setExpanded] = useState(false);
      return createElement('button', { type: 'button', style: buttonStyle, 'data-framework-handle': 'react', onClick: (event) => { event.stopPropagation(); flushSync(() => setExpanded((previous) => !previous)); value.commands.requestMeasurement(); } }, expanded ? 'Wide port' : 'Port');
    }
    const render = (next: C) => flushSync(() => root.render(createElement(Handle, { value: next })));
    render(context);
    return { update: render, dispose() { flushSync(() => root.unmount()); } };
  };
}

// GraphkitCanvas, useGraphkit and the parts of createVueRenderer that the shared conformance suite does not cover.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, defineComponent, effectScope, h, inject, nextTick, ref, shallowRef, type PropType } from 'vue';
import { createGraphState, createWorkflowCanvas, createWorkflowRendererRegistry, type WorkflowCanvas, type WorkflowCanvasEdge, type WorkflowCanvasGraph, type WorkflowCanvasNode, type WorkflowCanvasRendererContext } from '@beehexa/graphkit';
import { createVueRenderer, GraphkitCanvas, useGraphkit, type GraphkitCanvasInstance, type GraphkitGraph } from '../index.js';

const graphOf = (first = 'Alpha'): WorkflowCanvasGraph & { nodes: WorkflowCanvasNode[]; edges: WorkflowCanvasEdge[] } => ({
  nodes: [{ id: 'a', label: first, position: { x: 0, y: 0 } }, { id: 'b', label: 'Beta', position: { x: 240, y: 0 } }],
  edges: [{ id: 'ab', source: 'a', target: 'b' }],
});
const labels = (root: Element) => [...root.querySelectorAll('[data-node-id]')].map(node => node.textContent?.trim()).sort();

const cleanups: (() => void)[] = [];
afterEach(() => { for (const cleanup of cleanups.splice(0).reverse()) cleanup(); });
const hostElement = () => { const element = document.createElement('div'); document.body.append(element); cleanups.push(() => element.remove()); return element; };

describe('GraphkitCanvas', () => {
  it('mounts one canvas, exposes its handle, applies a new graph object and destroys the canvas on unmount', async () => {
    const graph = shallowRef(graphOf()); const ready = vi.fn(); const view = ref<GraphkitCanvasInstance>();
    const tick = ref(0);
    const app = createApp(defineComponent({ setup: () => () => h('section', { 'data-tick': tick.value }, [h(GraphkitCanvas, { ref: view, graph: graph.value, onReady: ready, class: 'host', style: 'height: 300px' })]) }));
    const element = hostElement(); app.mount(element);

    expect(ready).toHaveBeenCalledTimes(1);
    const canvas = ready.mock.calls[0]![0] as WorkflowCanvas;
    expect(view.value!.canvas).toBe(canvas);
    expect(element.querySelectorAll('.host > .graphkit-canvas')).toHaveLength(1);
    expect(labels(element)).toEqual(['Alpha', 'Beta']);

    const setGraph = vi.spyOn(canvas, 'setGraph'); const destroy = vi.spyOn(canvas, 'destroy');
    tick.value++; await nextTick();
    expect(setGraph).not.toHaveBeenCalled();

    graph.value = graphOf('Alpha 2'); await nextTick();
    expect(setGraph).toHaveBeenCalledTimes(1);
    expect(labels(element)).toEqual(['Alpha 2', 'Beta']);

    app.unmount();
    expect(destroy).toHaveBeenCalledTimes(1);
    expect(element.querySelector('.graphkit-canvas')).toBeNull();
  });

  it('passes options to the canvas it creates, so Vue renderers draw its custom nodes', () => {
    const Card = defineComponent({
      props: { context: { type: Object as PropType<WorkflowCanvasRendererContext>, required: true } },
      setup: props => () => h('strong', { 'data-vue-card': props.context.id }, (props.context.state as { label?: string }).label),
    });
    const renderers = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(failure => { throw failure.error; });
    renderers.register('node', 'card', createVueRenderer(Card));
    const graph = graphOf(); graph.nodes[1] = { ...graph.nodes[1]!, type: 'card' };
    const app = createApp(() => h(GraphkitCanvas, { graph, options: { renderers } }));
    const element = hostElement(); app.mount(element); cleanups.push(() => app.unmount());
    expect([...element.querySelectorAll('[data-vue-card]')].map(card => card.textContent)).toEqual(['Beta']);
  });

  it('lets an invalid graph fail the mount instead of drawing a partial canvas', () => {
    const errors: unknown[] = [];
    const app = createApp(() => h(GraphkitCanvas, { graph: { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'a', label: 'A again', position: { x: 0, y: 0 } }], edges: [] } }));
    app.config.errorHandler = error => { errors.push(error); };
    const element = hostElement(); app.mount(element); cleanups.push(() => app.unmount());
    expect(errors).toHaveLength(1);
    expect(element.querySelector('.graphkit-canvas')).toBeNull();
  });
});

describe('useGraphkit', () => {
  it('follows the GraphkitCanvas handle: undefined before ready, each committed revision, undefined after unmount', async () => {
    const shown = ref(true); let state!: GraphkitGraph; let canvas!: WorkflowCanvas;
    const app = createApp(defineComponent({
      setup() {
        const view = ref<GraphkitCanvasInstance>();
        state = useGraphkit(() => view.value?.canvas);
        return () => (shown.value ? h(GraphkitCanvas, { ref: view, graph: graphOf(), onReady: (ready: WorkflowCanvas) => { canvas = ready; } }) : null);
      },
    }));
    expect(state).toBeUndefined();
    const element = hostElement(); app.mount(element); cleanups.push(() => app.unmount());
    await nextTick();
    expect(state.graph.value?.nodes.map(node => node.label)).toEqual(['Alpha', 'Beta']);
    const first = state.revision.value!;

    canvas.setGraph(graphOf('Alpha 2'));
    expect(state.revision.value).toBeGreaterThan(first);
    expect(state.graph.value?.nodes.map(node => node.label)).toEqual(['Alpha 2', 'Beta']);

    shown.value = false; await nextTick();
    expect(state.revision.value).toBeUndefined();
    expect(state.graph.value).toBeUndefined();
  });

  it('stops reading the graph state when its scope stops', () => {
    const graphState = createGraphState<WorkflowCanvasNode, WorkflowCanvasEdge>(graphOf());
    const scope = effectScope();
    const state = scope.run(() => useGraphkit(graphState))!;
    const getSnapshot = vi.spyOn(graphState, 'getSnapshot');
    graphState.updateNode('a', { label: 'Alpha 2' });
    expect(getSnapshot).toHaveBeenCalledTimes(1);
    expect(state.graph.value?.nodes[0]!.label).toBe('Alpha 2');

    scope.stop(); const stopped = state.revision.value;
    graphState.updateNode('a', { label: 'Alpha 3' });
    expect(getSnapshot).toHaveBeenCalledTimes(1);
    expect(state.revision.value).toBe(stopped);
    expect(state.graph.value?.nodes[0]!.label).toBe('Alpha 2');
  });
});

describe('createVueRenderer', () => {
  it('draws edges in the SVG namespace on a live canvas', () => {
    const Edge = defineComponent({
      props: { context: { type: Object as PropType<WorkflowCanvasRendererContext>, required: true } },
      setup: props => () => h('path', { 'data-vue-edge': props.context.id, d: props.context.geometry.path ?? '' }),
    });
    const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(failure => { throw failure.error; });
    registry.register('edge', 'vue', createVueRenderer(Edge));
    const graph = graphOf(); graph.edges[0] = { ...graph.edges[0]!, type: 'vue' };
    const canvas = createWorkflowCanvas(hostElement(), graph, { renderers: registry });
    cleanups.push(() => canvas.destroy());
    const path = document.querySelector('[data-vue-edge="ab"]')!;
    expect(path.namespaceURI).toBe('http://www.w3.org/2000/svg');
    expect(path.parentElement?.namespaceURI).toBe('http://www.w3.org/2000/svg');
  });

  it('gives the component the provides of the app context it is handed', () => {
    const app = createApp({ render: () => null }); app.provide('greeting', 'from the host app');
    const Card = defineComponent({ setup: () => { const greeting = inject<string>('greeting', 'none'); return () => h('span', { 'data-greeting': '' }, greeting); } });
    const element = hostElement();
    const context = { id: 'n', type: 'card', state: {}, geometry: {}, commands: {} } as WorkflowCanvasRendererContext;
    const withContext = createVueRenderer(Card, { appContext: app._context })(element, context);
    const without = createVueRenderer(Card)(hostElement(), context);
    expect(element.textContent).toBe('from the host app');
    withContext.dispose(); without.dispose();
    expect(element.childNodes).toHaveLength(0);
  });
});

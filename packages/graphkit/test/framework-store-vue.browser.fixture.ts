// F39 (Story 6.3 T4, framework host): Vue binding of createWorkflowFrameworkStore through the public entry only.
// A shallowRef follows the store revision via subscribe; the subscription is released on unmount.
import { createApp, h, nextTick, onBeforeUnmount, onMounted, shallowRef } from 'vue';
import { createGraphState, createWorkflowCanvas, createWorkflowFrameworkStore, type WorkflowCanvas } from '../src/index.js';
const result = document.querySelector<HTMLElement>('#result')!;
void (async () => {
  try {
    const initial = { nodes: [{ id: 'a', label: 'Initial', position: { x: 20, y: 20 }, width: 120, height: 48 }], edges: [] };
    const state = createGraphState(initial); const store = createWorkflowFrameworkStore(state);
    // Count live subscriptions through the public subscribe contract.
    let live = 0; const subscribe = (listener: () => void) => { const stop = store.subscribe(listener); live++; let stopped = false; return () => { if (!stopped) { stopped = true; live--; } stop(); }; };
    let canvas: WorkflowCanvas | undefined; let renders = 0;
    const useWorkflowStore = () => {
      const revision = shallowRef(store.getSnapshot()); const graph = shallowRef(store.getGraph());
      let stop: (() => void) | undefined;
      onMounted(() => { stop = subscribe(() => { revision.value = store.getSnapshot(); graph.value = store.getGraph(); }); });
      onBeforeUnmount(() => { stop?.(); stop = undefined; });
      return { revision, graph };
    };
    const host = shallowRef<HTMLElement | null>(null);
    const App = { setup() {
      const { revision, graph } = useWorkflowStore();
      onMounted(() => { canvas = createWorkflowCanvas(host.value!, { nodes: [], edges: [] }, { jumps: false }); canvas.setGraph(store.getGraph() as never); });
      onBeforeUnmount(() => canvas?.destroy());
      return () => { renders++; return h('section', [h('span', { 'data-revision': '' }, String(revision.value)), h('span', { 'data-label': '' }, graph.value.nodes[0]?.label ?? ''), h('div', { ref: host, style: 'width:400px;height:200px' })]); };
    } };
    const container = document.querySelector<HTMLElement>('#vue')!; const app = createApp(App); app.mount(container); await nextTick();
    const start = { revision: Number(container.querySelector('[data-revision]')!.textContent), label: container.querySelector('[data-label]')!.textContent, live };
    // Host replaces the graph: the store revision advances and Vue re-renders from the ref.
    state.sync({ nodes: [{ ...initial.nodes[0]!, label: 'After setGraph' }], edges: [] }); canvas!.setGraph(state.getSnapshot() as never); await nextTick();
    const after = { revision: Number(container.querySelector('[data-revision]')!.textContent), label: container.querySelector('[data-label]')!.textContent, storeRevision: store.getSnapshot(), canvasLabel: canvas!.getSnapshot().nodes[0]?.label };
    const rendersBeforeUnmount = renders; app.unmount();
    // After unmount: no live subscription, and a further change neither throws nor re-renders.
    state.sync({ nodes: [{ ...initial.nodes[0]!, label: 'After unmount' }], edges: [] }); await nextTick();
    const unmounted = { live, renders: renders - rendersBeforeUnmount, canvasRemoved: !container.querySelector('.graphkit-canvas') };
    store.dispose(); state.destroy();
    result.textContent = JSON.stringify({ start, after, unmounted });
  } catch (error) { result.textContent = `error ${String((error as Error)?.stack ?? error)}`; }
})();

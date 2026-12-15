import * as React from 'react';
import { hydrateRoot } from 'react-dom/client';
import { createSSRApp, h, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import { createWorkflowCanvas, type WorkflowCanvas } from '../src/canvas.js';
import { createGraphState } from '../src/graph-state.js';
import { createWorkflowFrameworkStore } from '../src/framework-store.js';
const result = document.querySelector<HTMLElement>('#result')!;
const payload = JSON.parse(document.querySelector('#workflow-data')!.textContent!) as { graph: { nodes: Array<{ id: string; label: string; position: { x: number; y: number }; width: number; height: number }>; edges: [] }; viewport: { x: number; y: number; zoom: number } };
const initial = payload.graph;
const changed = { nodes: [{ ...initial.nodes[0]!, label: 'Hydrated update' }], edges: [] };
const viewport = payload.viewport;
const wait = async (predicate: () => boolean) => { for (let i = 0; i < 200; i++) { if (predicate()) return; await new Promise(resolve => setTimeout(resolve, 10)); } throw new Error('Framework hydration timed out'); };
void (async () => {
  const previousError = console.error; const previousWarn = console.warn; const warnings: unknown[][] = []; console.error = (...args) => { warnings.push(args); }; console.warn = (...args) => { warnings.push(args); };
  try {
    let reactCanvas: WorkflowCanvas | undefined; let reactMounts = 0; let reactDisposals = 0;
    const graphState = createGraphState(initial); const frameworkStore = createWorkflowFrameworkStore(graphState);
    function ReactHost({ count }: { count: number }) {
      React.useSyncExternalStore(frameworkStore.subscribe, frameworkStore.getSnapshot, frameworkStore.getServerSnapshot);
      const graph = frameworkStore.getGraph();
      const host = React.useRef<HTMLDivElement>(null);
      React.useEffect(() => { reactMounts++; const canvas = createWorkflowCanvas(host.current!, initial); canvas.setViewport(viewport); reactCanvas = canvas; return () => { canvas.destroy(); reactDisposals++; }; }, []);
      return React.createElement('section', null, React.createElement('span', null, count), React.createElement('span', { 'data-store-label': '' }, graph.nodes[0]?.label), React.createElement('div', { 'data-canvas-host': 'react', ref: host }));
    }
    const reactContainer = document.querySelector<HTMLElement>('#react')!; const reactServerHost = reactContainer.querySelector('[data-canvas-host=react]'); const reactRoot = hydrateRoot(reactContainer, React.createElement(ReactHost, { count: 0 }));
    await wait(() => !!reactCanvas); const reactState = reactCanvas!.graphState; const reactRootElement = reactContainer.querySelector('.graphkit-canvas')!;
    reactCanvas!.setGraph(changed); graphState.updateNode('a', { label: 'Store update' }); reactRoot.render(React.createElement(ReactHost, { count: 1 })); await wait(() => reactContainer.querySelector('span')?.textContent === '1' && reactContainer.querySelector('[data-store-label]')?.textContent === 'Store update');
    const reactStable = reactCanvas!.graphState === reactState && reactCanvas!.getSnapshot().nodes[0]?.label === 'Hydrated update' && JSON.stringify(reactCanvas!.getViewport()) === JSON.stringify(viewport) && reactMounts === 1 && reactContainer.querySelector('[data-canvas-host=react]') === reactServerHost;
    reactRoot.unmount(); frameworkStore.dispose(); graphState.destroy(); const reactClean = reactDisposals === 1 && !reactRootElement.isConnected;
    let vueCanvas: WorkflowCanvas | undefined; let vueMounts = 0; let vueDisposals = 0; const count = ref(0); const vueHost = ref<HTMLElement | null>(null);
    const VueHost = { setup() { onMounted(() => { vueMounts++; const canvas = createWorkflowCanvas(vueHost.value!, initial); canvas.setViewport(viewport); vueCanvas = canvas; }); onBeforeUnmount(() => { vueCanvas!.destroy(); vueDisposals++; }); return () => h('section', [h('span', count.value), h('div', { 'data-canvas-host': 'vue', ref: vueHost })]); } };
    const vueContainer = document.querySelector<HTMLElement>('#vue')!; const vueServerHost = vueContainer.querySelector('[data-canvas-host=vue]'); const app = createSSRApp(VueHost); app.mount(vueContainer); await nextTick();
    const vueState = vueCanvas!.graphState; const vueRootElement = vueContainer.querySelector('.graphkit-canvas')!;
    vueCanvas!.setGraph(changed); count.value = 1; await nextTick();
    const vueStable = vueCanvas!.graphState === vueState && vueCanvas!.getSnapshot().nodes[0]?.label === 'Hydrated update' && JSON.stringify(vueCanvas!.getViewport()) === JSON.stringify(viewport) && vueMounts === 1 && vueContainer.querySelector('[data-canvas-host=vue]') === vueServerHost;
    app.unmount(); const vueClean = vueDisposals === 1 && !vueRootElement.isConnected;
    result.textContent = JSON.stringify({ reactStable, reactClean, vueStable, vueClean, warnings: warnings.map(entry => entry.map(String)) });
  } catch (error) { result.textContent = `error ${String(error)}`; } finally { console.error = previousError; console.warn = previousWarn; }
})();

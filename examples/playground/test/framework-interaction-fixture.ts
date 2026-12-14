import '@beehexa/design-tokens/css';
import '../demo/style.css';
import { createWorkflowRendererRegistry, type WorkflowCanvasRendererContext, type WorkflowRendererFactory, type WorkflowCanvasGraph } from '@beehexa/graphkit';
import { createdCanvases } from './framework-interaction-shim';
import { createReactEdgeRenderer, createReactHandleRenderer, createReactNodeRenderer, createVueEdgeRenderer, createVueHandleRenderer, createVueNodeRenderer } from '../demo/framework-renderers';
import { mountJavaScriptHost, mountReactHost, mountVueHost, type FrameworkCanvasHost } from '../demo/framework-hosts';

const labelOf = (context: WorkflowCanvasRendererContext) => 'label' in context.state ? context.state.label ?? context.id : context.id;
// JavaScript baseline mirrors demo/frameworks.ts (that module has page side effects, so it is not imported).
const jsNode: WorkflowRendererFactory<WorkflowCanvasRendererContext> = (container, context) => {
  const doc = container.ownerDocument; const card = doc.createElement('div'); card.dataset.frameworkCard = 'javascript';
  const label = doc.createElement('span'); label.dataset.label = ''; label.textContent = labelOf(context);
  const button = doc.createElement('button'); button.type = 'button'; button.textContent = 'Count: 0'; let count = 0;
  button.addEventListener('pointerdown', (event) => event.stopPropagation());
  button.addEventListener('click', (event) => { event.stopPropagation(); button.textContent = `Count: ${++count}`; });
  card.append(label, button); container.append(card);
  return { update: (next) => { label.textContent = labelOf(next); }, dispose: () => { card.remove(); } };
};
const jsEdge: WorkflowRendererFactory<WorkflowCanvasRendererContext> = (container, context) => {
  const doc = container.ownerDocument; const group = doc.createElementNS('http://www.w3.org/2000/svg', 'g'); group.dataset.frameworkEdge = 'javascript';
  const path = doc.createElementNS('http://www.w3.org/2000/svg', 'path'); path.setAttribute('fill', 'none'); path.setAttribute('stroke', 'var(--bh-diagram-edge)'); path.setAttribute('stroke-width', '2');
  group.append(path); container.append(group);
  const render = (next: WorkflowCanvasRendererContext) => { path.setAttribute('d', next.geometry.path ?? ''); }; render(context);
  return { update: render, dispose: () => { group.remove(); } };
};
const jsHandle: WorkflowRendererFactory<WorkflowCanvasRendererContext> = (container, context) => {
  const button = container.ownerDocument.createElement('button'); button.type = 'button'; button.dataset.frameworkHandle = 'javascript'; button.textContent = 'Port';
  let current = context; let expanded = false;
  button.addEventListener('click', (event) => { event.stopPropagation(); expanded = !expanded; button.textContent = expanded ? 'Wide port' : 'Port'; current.commands.requestMeasurement(); });
  container.append(button);
  return { update: (next) => { current = next; }, dispose: () => { button.remove(); } };
};
const graph = (): WorkflowCanvasGraph => ({
  nodes: [
    { id: 'start', label: 'Start', position: { x: 20, y: 40 }, handles: [{ id: 'out', kind: 'source', side: 'right', type: 'custom-handle' }] },
    { id: 'custom', label: 'Review order', type: 'custom', position: { x: 300, y: 40 }, handles: [{ id: 'in', kind: 'target', side: 'left', type: 'custom-handle' }] },
    { id: 'other', label: 'Other', type: 'custom', position: { x: 300, y: 200 }, handles: [{ id: 'in2', kind: 'target', side: 'left', type: 'custom-handle' }] },
    { id: 'plain', label: 'Plain', position: { x: 20, y: 200 }, handles: [{ id: 'pout', kind: 'source', side: 'right' }] },
  ],
  edges: [{ id: 'start-custom', source: 'start', target: 'custom', type: 'custom-edge', sourceHandle: 'out', targetHandle: 'in' }],
});
const hosts = [
  { id: 'javascript', node: jsNode, edge: jsEdge, handle: jsHandle, mount: mountJavaScriptHost },
  { id: 'vue', node: createVueNodeRenderer(labelOf), edge: createVueEdgeRenderer(labelOf), handle: createVueHandleRenderer(), mount: mountVueHost },
  { id: 'react', node: createReactNodeRenderer(labelOf), edge: createReactEdgeRenderer(labelOf), handle: createReactHandleRenderer(), mount: mountReactHost },
];
const failures: string[] = [];
const instances: Record<string, FrameworkCanvasHost> = {};
void (async () => {
  for (const host of hosts) {
    const container = document.querySelector<HTMLElement>(`#${host.id}-canvas`)!;
    const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>((failure) => { failures.push(`${host.id} ${failure.kind} ${failure.id}: ${String(failure.error)}`); });
    registry.register('node', 'custom', host.node); registry.register('edge', 'custom-edge', host.edge); registry.register('handle', 'custom-handle', host.handle);
    instances[host.id] = host.mount(container, graph(), { renderers: registry, jumps: false });
  }
  await Promise.all(Object.values(instances).map((instance) => instance.ready));
  const canvasOf = (id: string) => createdCanvases.find((entry) => document.querySelector(`#${id}-canvas`)!.contains(entry.container))!.canvas;
  for (const host of hosts) canvasOf(host.id).setViewport({ x: 0, y: 0, zoom: 1 });
  Object.assign(window, { interactionFixture: { canvasOf, failures, instances, reset: (id: string) => { const c = canvasOf(id); c.setGraph(graph()); c.setViewport({ x: 0, y: 0, zoom: 1 }); }, ready: true } });
})().catch((error) => { Object.assign(window, { interactionFixture: { error: String(error) } }); });

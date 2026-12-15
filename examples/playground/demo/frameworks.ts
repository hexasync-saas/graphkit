import '@beehexa/graphkit/theme.css';
import { createWorkflowRendererRegistry, type WorkflowCanvasRendererContext, type WorkflowCanvasGraph, type WorkflowRendererFactory } from '@beehexa/graphkit';
import { createReactEdgeRenderer, createReactHandleRenderer, createReactNodeRenderer, createVueEdgeRenderer, createVueHandleRenderer, createVueNodeRenderer } from './framework-renderers';
import { mountJavaScriptHost, mountReactHost, mountVueHost, type FrameworkCanvasHost } from './framework-hosts';
import './style.css';

const status = document.querySelector<HTMLElement>('#status');
const update = document.querySelector<HTMLButtonElement>('#update');
const unmount = document.querySelector<HTMLButtonElement>('#unmount');
const mount = document.querySelector<HTMLButtonElement>('#mount');
if (!status || !update || !unmount || !mount) throw new Error('Framework playground controls are missing.');
const labelOf = (context: WorkflowCanvasRendererContext) => 'label' in context.state ? context.state.label ?? context.id : context.id;
const javascriptRenderer: WorkflowRendererFactory<WorkflowCanvasRendererContext> = (container, context) => {
  const doc = container.ownerDocument;
  const card = doc.createElement('div'); card.dataset.frameworkCard = 'javascript';
  const label = doc.createElement('span'); label.dataset.label = ''; label.textContent = labelOf(context);
  const button = doc.createElement('button'); button.type = 'button'; button.textContent = 'Count: 0';
  let count = 0;
  button.addEventListener('pointerdown', (event) => event.stopPropagation());
  button.addEventListener('click', (event) => { event.stopPropagation(); button.textContent = `Count: ${++count}`; });
  card.append(label, button); container.append(card);
  return { update: (next) => { label.textContent = labelOf(next); }, dispose: () => { card.remove(); } };
};
const javascriptEdge: WorkflowRendererFactory<WorkflowCanvasRendererContext> = (container, context) => {
  const doc = container.ownerDocument;
  const group = doc.createElementNS('http://www.w3.org/2000/svg', 'g'); group.dataset.frameworkEdge = 'javascript';
  const path = doc.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('fill', 'none'); path.setAttribute('stroke', 'var(--bh-diagram-edge)'); path.setAttribute('stroke-width', '2');
  const label = doc.createElementNS('http://www.w3.org/2000/svg', 'text'); label.dataset.edgeText = ''; label.setAttribute('text-anchor', 'middle'); label.setAttribute('fill', 'var(--bh-diagram-edge-label-text)');
  const render = (next: WorkflowCanvasRendererContext) => { path.setAttribute('d', next.geometry.path ?? ''); label.setAttribute('x', String(next.geometry.x)); label.setAttribute('y', String(next.geometry.y - 8)); label.textContent = labelOf(next); };
  group.append(path, label); container.append(group); render(context);
  return { update: render, dispose: () => { group.remove(); } };
};
const javascriptHandle: WorkflowRendererFactory<WorkflowCanvasRendererContext> = (container, context) => {
  const button = container.ownerDocument.createElement('button'); button.type = 'button'; button.dataset.frameworkHandle = 'javascript'; button.textContent = 'Port';
  let current = context; let expanded = false;
  button.addEventListener('click', (event) => { event.stopPropagation(); expanded = !expanded; button.textContent = expanded ? 'Wide port' : 'Port'; current.commands.requestMeasurement(); });
  container.append(button);
  return { update: (next) => { current = next; }, dispose: () => { button.remove(); } };
};
const hosts: { id: string; renderer: WorkflowRendererFactory<WorkflowCanvasRendererContext>; edge: WorkflowRendererFactory<WorkflowCanvasRendererContext>; handle: WorkflowRendererFactory<WorkflowCanvasRendererContext>; mount: typeof mountJavaScriptHost; instance?: FrameworkCanvasHost; failure?: string }[] = [
  { id: 'javascript', renderer: javascriptRenderer, edge: javascriptEdge, handle: javascriptHandle, mount: mountJavaScriptHost },
  { id: 'vue', renderer: createVueNodeRenderer(labelOf), edge: createVueEdgeRenderer(labelOf), handle: createVueHandleRenderer(), mount: mountVueHost },
  { id: 'react', renderer: createReactNodeRenderer(labelOf), edge: createReactEdgeRenderer(labelOf), handle: createReactHandleRenderer(), mount: mountReactHost },
];
let version = 0;
const graph = (): WorkflowCanvasGraph => ({
  nodes: [
    { id: 'start', label: 'Start', position: { x: 20, y: 80 }, handles: [{ id: 'out', kind: 'source', side: 'right', type: 'custom-handle' }] },
    { id: 'custom', label: `Review order ${version}`, type: 'custom', position: { x: 320, y: 80 }, handles: [{ id: 'in', kind: 'target', side: 'left', type: 'custom-handle' }] },
  ],
  edges: [{ id: 'start-custom', source: 'start', target: 'custom', type: 'custom-edge', sourceHandle: 'out', targetHandle: 'in', label: `Review link ${version}` }],
});
async function mountAll() {
  update!.disabled = true; unmount!.disabled = true; mount!.disabled = true;
  status!.textContent = 'Mounting canvases.';
  try {
    for (const host of hosts) {
      host.failure = undefined;
      const container = document.querySelector<HTMLElement>(`#${host.id}-canvas`);
      if (!container) throw new Error(`${host.id} canvas host is missing.`);
      const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>((failure) => { host.failure = `${failure.kind} ${failure.id}: ${String(failure.error)}`; status!.textContent = `${host.id}: ${host.failure}`; });
      registry.register('node', 'custom', host.renderer);
      registry.register('edge', 'custom-edge', host.edge);
      registry.register('handle', 'custom-handle', host.handle);
      host.instance = host.mount(container, graph(), { renderers: registry });
    }
    await Promise.all(hosts.map((host) => host.instance!.ready));
    const failedRenderer = hosts.find((host) => host.failure);
    if (failedRenderer) throw new Error(`${failedRenderer.id}: ${failedRenderer.failure}`);
    update!.disabled = false; unmount!.disabled = false;
    status!.textContent = 'All canvases mounted.';
  } catch (error) {
    await Promise.allSettled(hosts.map(async (host) => { try { await host.instance?.dispose(); } finally { host.instance = undefined; } }));
    mount!.disabled = false;
    status!.textContent = `Could not mount canvases: ${error instanceof Error ? error.message : String(error)}`;
  }
}
update.addEventListener('click', () => {
  version++;
  update.disabled = true; unmount.disabled = true;
  status.textContent = 'Updating canvases.';
  const next = graph();
  for (const host of hosts) host.failure = undefined;
  void Promise.allSettled(hosts.map(async (host) => {
    if (!host.instance) throw new Error(`${host.id} canvas is not mounted.`);
    await host.instance.update(next);
    if (host.failure) throw new Error(`${host.id}: ${host.failure}`);
  })).then((results) => {
    const failures = results.flatMap((result, index) => result.status === 'rejected' ? [`${hosts[index]!.id}: ${String(result.reason)}`] : []);
    status.textContent = failures.length ? `Could not update canvases: ${failures.join('; ')}` : 'All canvases updated.';
    update.disabled = false; unmount.disabled = false;
  });
});
unmount.addEventListener('click', () => {
  update.disabled = true; unmount.disabled = true;
  status.textContent = 'Unmounting canvases.';
  void Promise.allSettled(hosts.map(async (host) => { try { await host.instance?.dispose(); } finally { host.instance = undefined; } })).then((results) => {
    mount.disabled = false;
    const failure = results.find((result) => result.status === 'rejected');
    status.textContent = failure ? `Could not unmount canvases: ${String(failure.reason)}` : 'All canvases unmounted.';
  });
});
mount.addEventListener('click', () => { void mountAll(); });
window.addEventListener('pagehide', (event) => { if (!event.persisted) void Promise.allSettled(hosts.map((host) => host.instance?.dispose())); });
void mountAll();

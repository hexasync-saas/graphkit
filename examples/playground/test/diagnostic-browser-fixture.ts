import '@beehexa/design-tokens/css';
import { createWorkflowCanvas, createWorkflowRendererRegistry, type WorkflowCanvasRendererContext, type WorkflowDiagnostic } from '@beehexa/graphkit';
const events: WorkflowDiagnostic[] = [];
const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(({ error }) => { throw error; });
const host = document.querySelector<HTMLElement>('#canvas-a')!;
const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'node', label: 'Node', type: 'custom', position: { x: 30, y: 40 } }], edges: [] }, { renderers: registry, diagnostics: { missingRendererTypes: true, visibleZeroViewport: true }, onDiagnostic: event => events.push(event) });
let unregister: (() => void) | undefined;
Object.assign(window, { diagnosticFixture: { canvas, events, register() { unregister = registry.register('node', 'custom', container => { container.textContent = 'Ready'; return { update() {}, dispose() {} }; }); }, unregister() { unregister?.(); } } });

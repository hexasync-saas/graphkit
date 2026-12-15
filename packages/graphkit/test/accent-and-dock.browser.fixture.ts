// --graphkit-accent, the dock action visibility policy and edgePresentation.reducedMotion, read in Chromium.
import { createWorkflowCanvas } from '../src/canvas.js';
import { createWorkflowMinimap } from '../src/minimap.js';
import { createWorkflowTraceControl } from '../src/trace-control.js';

const host = document.querySelector<HTMLElement>('#host')!;
const canvasHost = document.createElement('div'); canvasHost.style.cssText = 'width:700px;height:420px;position:relative'; host.append(canvasHost);
const card = { kindLabel: 'Step' };
const canvas = createWorkflowCanvas(canvasHost, {
  nodes: [{ id: 'a', label: 'A', position: { x: 40, y: 40 }, width: 160, height: 64, cardLook: card }, { id: 'b', label: 'B', position: { x: 420, y: 40 }, width: 160, height: 64, cardLook: card }, { id: 'c', label: 'C', position: { x: 420, y: 240 }, width: 160, height: 64, cardLook: card, selected: true }],
  edges: [{ id: 'rest', source: 'a', target: 'b', animated: true }, { id: 'active', source: 'a', target: 'c', selected: true }],
}, { jumps: false, controlsPolicy: { showResetView: false } });
canvas.setEdgeAnimationPaused(true);
const minimapHost = document.createElement('div'); minimapHost.style.cssText = 'width:120px;height:80px'; host.append(minimapHost);
const minimap = createWorkflowMinimap(minimapHost, { nodes: [{ id: 'm', position: { x: 0, y: 0 }, width: 20, height: 20, selected: true }], viewport: { x: 0, y: 0, zoom: 1 }, pane: { width: 100, height: 100 } }, { autoHide: false, onViewportChange() {} });
const traceHost = document.createElement('div'); host.append(traceHost);
createWorkflowTraceControl(traceHost, { trace: { id: 'A', direction: 'in', depth: 2, nodeCount: 3, total: 4 }, onChange() {}, onClear() {} });
const staticHost = document.createElement('div'); staticHost.style.cssText = 'width:400px;height:200px;position:relative'; host.append(staticHost);
const still = createWorkflowCanvas(staticHost, { nodes: [{ id: 'x', label: 'X', position: { x: 0, y: 0 } }, { id: 'y', label: 'Y', position: { x: 250, y: 0 } }], edges: [{ id: 'moving', source: 'x', target: 'y', animated: true }] }, { jumps: false, edgePresentation: { reducedMotion: true } });

const q = <T extends Element>(selector: string, scope: ParentNode = host) => scope.querySelector<T>(selector)!;
/** Resolve a CSS value in the context of an element, the way a default would. */
const probe = (parent: Element, property: string, value: string) => {
  const element = document.createElement('span'); element.style.setProperty(property, value); parent.append(element);
  const result = getComputedStyle(element).getPropertyValue(property); element.remove(); return result;
};
const read = () => {
  const tile = q<HTMLElement>('[data-node-id="a"] [data-card-field="icon"][data-card-default-icon]');
  return {
    edge: getComputedStyle(q('[data-edge-id="rest"]', canvasHost)).stroke,
    edgeActive: getComputedStyle(q('[data-edge-id="active"]', canvasHost)).stroke,
    dockSelected: getComputedStyle(q('[data-workflow-animation-pause]', canvasHost)).color,
    traceBar: getComputedStyle(q('[data-trace-all]', traceHost)).accentColor,
    minimap: getComputedStyle(q('[data-minimap-node="m"] path', minimapHost)).stroke,
    tileFg: getComputedStyle(tile).color,
    tileBg: getComputedStyle(tile).backgroundColor,
    nodeRing: /rgba?\([^)]*\)/.exec(getComputedStyle(q('[data-node-id="c"]', canvasHost)).boxShadow)?.[0] ?? '',
  };
};
const root = q<HTMLElement>('.graphkit-canvas', canvasHost);
/** Each default resolved from its design token alone, as before --graphkit-accent existed. */
const tokens = () => ({
  edge: probe(root, 'color', 'var(--bh-color-border-info)'), edgeActive: probe(root, 'color', 'var(--bh-diagram-selection-ring)'), dockSelected: probe(root, 'color', 'var(--bh-color-text-info)'),
  traceBar: probe(traceHost, 'color', 'var(--bh-color-border-selected)'), minimap: probe(minimapHost, 'color', 'var(--bh-color-border-selected)'),
  tileFg: probe(root, 'color', 'var(--bh-color-icon-info)'), tileBg: probe(root, 'background-color', 'var(--bh-color-background-info-subtle)'),
  nodeRing: probe(root, 'color', 'var(--bh-diagram-selection-ring)'),
  text: probe(root, 'color', 'var(--bh-color-text)'),
});
const mix = (color: string) => probe(root, 'background-color', `color-mix(in srgb, ${color} 15%, transparent)`);
const dock = () => ['resetView', 'relayout', 'fullscreen', 'exportPng'].map(name => { const button = canvasHost.querySelector<HTMLElement>(`[data-workflow-viewer-action="${name}"]`); return button ? button.hidden ? 'hidden' : 'shown' : 'absent'; });
const focusAction = (name: string) => { canvasHost.querySelector<HTMLElement>(`[data-workflow-viewer-action="${name}"]`)!.focus(); return document.activeElement?.getAttribute('data-workflow-viewer-action') ?? document.activeElement?.className ?? null; };
const motion = () => ({ still: getComputedStyle(q('[data-edge-id="moving"]', staticHost)).animationName, pauseHidden: q<HTMLButtonElement>('[data-workflow-animation-pause]', staticHost).hidden, moving: getComputedStyle(q('[data-edge-id="rest"]', canvasHost)).animationName });
/** The trace bar font against the beehexa.design label font and the host page font. */
const traceFont = () => {
  const label = document.createElement('span'); label.style.font = 'var(--bh-font-label-default)'; traceHost.append(label);
  const result = { bar: getComputedStyle(traceHost.firstElementChild!).fontFamily, label: getComputedStyle(label).fontFamily, page: getComputedStyle(document.body).fontFamily };
  label.remove(); return result;
};
/** Count export pixels close to an RGB colour. */
const exported = async (rgb: [number, number, number]) => {
  const bitmap = await createImageBitmap(await canvas.exportPng());
  const surface = document.createElement('canvas'); surface.width = bitmap.width; surface.height = bitmap.height;
  const context = surface.getContext('2d')!; context.drawImage(bitmap, 0, 0); const data = context.getImageData(0, 0, bitmap.width, bitmap.height).data;
  let count = 0; for (let index = 0; index < data.length; index += 4) if (Math.abs(data[index]! - rgb[0]) < 12 && Math.abs(data[index + 1]! - rgb[1]) < 12 && Math.abs(data[index + 2]! - rgb[2]) < 12 && data[index + 3]! > 200) count++;
  return count;
};
Object.assign(window, { fixture: { read, tokens, traceFont, mix, dock, focusAction, motion, exported, canvas, set: (name: string, value: string) => host.style.setProperty(name, value), unset: (name: string) => host.style.removeProperty(name), contrast: (on: boolean) => { if (on) host.dataset.bhContrast = 'high'; else delete host.dataset.bhContrast; }, destroy: () => { canvas.destroy(); still.destroy(); minimap.destroy(); } } });
document.querySelector('#result')!.textContent = 'ready';

import { createWorkflowCanvas } from '../src/canvas.js';
import { createJumpControls } from '../src/jump-controls.js';

const wrapper = document.querySelector<HTMLElement>('#host')!;
const canvas = createWorkflowCanvas(wrapper, { nodes: [
  { id: 'a', label: 'A', position: { x: 10, y: 10 }, width: 160, height: 90, cardLook: { title: 'A', subtitle: 'Detail', kindLabel: 'Item', icon: '◆', tone: 'blue' } },
  { id: 'b', label: 'B', position: { x: 320, y: 10 }, width: 120, height: 80 },
  { id: 'g1', label: 'Group', position: { x: 20, y: 200 }, width: 260, height: 100, group: { expanded: false } },
  { id: 'g2', label: 'Subroutine', position: { x: 300, y: 200 }, width: 260, height: 100, shape: 'subroutine', group: { expanded: false } },
  { id: 'g3', label: 'Failed', position: { x: 580, y: 200 }, width: 200, height: 100, group: { expanded: false }, cardLook: { execution: { state: 'ranFailed', label: 'Failed' } } },
], edges: [
  { id: 'plain', source: 'a', target: 'b', label: 'Label', labelShowBg: true },
  { id: 'failure', source: 'a', target: 'b', execution: 'failed' },
  { id: 'selected', source: 'a', target: 'b', selected: true },
  { id: 'custom', source: 'a', target: 'b', tone: 'special', variant: 'failure' },
] }, { jumps: false, legendKinds: [{ kind: 'rect', label: 'Rectangle', shape: 'rect', renderIcon: container => { container.style.color = 'rgb(12, 34, 56)'; container.textContent = 'X'; return { dispose() {} }; } }, { kind: 'sub', label: 'Subroutine', shape: 'subroutine' }], edgePresentation: { tones: { special: { stroke: 'rgb(21, 43, 65)' } } } });
const root = wrapper.querySelector<HTMLElement>('.graphkit-canvas')!;
const jumpHost = document.createElement('div'); root.append(jumpHost);
const jump = createJumpControls(jumpHost, { nodeId: 'a', edges: [{ id: 'sample-jump', source: 'a', target: 'b' }], jumps: new Set(['sample-jump']), onJump() {} });
const query = (selector: string) => wrapper.querySelector<Element>(selector)!;
const probe = (token: string) => { const el = document.createElement('span'); el.style.color = `var(${token})`; root.append(el); const color = getComputedStyle(el).color; el.remove(); return color; };
wrapper.querySelector<HTMLElement>('button[aria-label="Legend"]')!.click(); canvas.setFindOpen(true);
wrapper.querySelector<HTMLElement>('[data-node-id="a"]')!.focus();
const values = () => ({
  text: probe('--bh-color-text'), edge: getComputedStyle(query('[data-edge-id="plain"]')).stroke,
  label: getComputedStyle(query('[data-edge-label="plain"]')).fill, labelBorder: getComputedStyle(query('[data-edge-label-background="plain"]')).stroke,
  focusWidth: getComputedStyle(query('[data-node-id="a"]')).outlineWidth,
  border: getComputedStyle(query('[data-node-id="a"]')).borderTopColor,
  muted: getComputedStyle(query('[data-node-id="a"] [data-card-rich]')).color,
  tone: getComputedStyle(query('[data-node-id="a"] [data-card-field="icon"]')).color,
  failure: getComputedStyle(query('[data-edge-id="failure"]')).stroke,
  selected: getComputedStyle(query('[data-edge-id="selected"]')).stroke,
  group: getComputedStyle(query('[data-node-id="g1"] [data-workflow-group-outline]')).stroke,
  subroutine: getComputedStyle(query('[data-node-id="g2"] [data-workflow-group-edge]')).stroke,
  subroutineDivider: getComputedStyle(query('[data-node-id="g2"] [data-workflow-group-dividers]')).stroke,
  failedGroup: getComputedStyle(query('[data-node-id="g3"] [data-workflow-group-outline]')).stroke,
  legendNode: getComputedStyle(query('.graphkit-legend-kind--rect svg path')).stroke,
  legendSubroutine: getComputedStyle(query('.graphkit-legend-kind--sub svg path:nth-child(2)')).stroke,
  legendLabel: getComputedStyle(query('.graphkit-legend svg rect')).stroke,
  legendIcon: getComputedStyle(query('.graphkit-legend-kind--rect [data-legend-icon]')).color,
  customEdge: getComputedStyle(query('[data-edge-id="custom"]')).stroke,
  legendCustomEdge: getComputedStyle([...wrapper.querySelectorAll('[aria-label="Arrows"] li')].find(row => row.textContent?.includes('Failure'))!.querySelector('svg path')!).stroke,
});
const controlWidths = () => {
  const entries: Record<string, string> = {};
  for (const [name, selector] of Object.entries({ legend: '.graphkit-legend button', trace: '[data-trace-clear]', find: '[data-workflow-find] input[type=search]', dock: '[data-workflow-viewer-action]', zoom: '[data-workflow-zoom-menu] > button', jump: '[data-jump="sample-jump"]' })) {
    const item = query(selector) as HTMLElement; item.focus();
    if (name === 'find') {
      if (document.activeElement !== item) throw new Error('Find input did not receive focus.');
      entries[name] = getComputedStyle(item.closest<HTMLElement>('[data-workflow-find]')!).outlineWidth;
    } else entries[name] = getComputedStyle(item).outlineWidth;
  }
  return entries;
};
const reports: unknown[] = [];
for (const theme of ['light', 'dark']) {
  document.documentElement.dataset.theme = theme; wrapper.removeAttribute('data-bh-contrast'); wrapper.querySelector<HTMLElement>('[data-node-id="a"]')!.focus(); const normal = values();
  canvas.trace('a', { direction: 'out', depth: 1 }); const normalControls = controlWidths(); canvas.clearTrace(); wrapper.querySelector<HTMLElement>('[data-node-id="a"]')!.focus(); wrapper.dataset.bhContrast = 'high'; const high = values(); canvas.trace('a', { direction: 'out', depth: 1 }); const highControls = controlWidths(); canvas.clearTrace(); wrapper.removeAttribute('data-bh-contrast'); wrapper.querySelector<HTMLElement>('[data-node-id="a"]')!.focus(); const restored = values(); canvas.trace('a', { direction: 'out', depth: 1 }); const restoredControls = controlWidths(); canvas.clearTrace();
  reports.push({ theme, normal, high, restored, normalControls, highControls, restoredControls, accent: getComputedStyle(root).getPropertyValue('--bh-border-width-accent').trim() });
}
const runtimeFocus: unknown[] = [];
for (const theme of ['light', 'dark']) {
  document.documentElement.dataset.theme = theme;
  const button = query('[data-jump="sample-jump"]') as HTMLButtonElement; button.focus(); wrapper.removeAttribute('data-bh-contrast');
  const beforeWidth = getComputedStyle(button).outlineWidth; wrapper.dataset.bhContrast = 'high'; const highWidth = getComputedStyle(button).outlineWidth;
  const retained = document.activeElement === button; wrapper.removeAttribute('data-bh-contrast'); const afterWidth = getComputedStyle(button).outlineWidth;
  runtimeFocus.push({ theme, beforeWidth, highWidth, afterWidth, retained });
}
document.body.dataset.runtimeFocus = JSON.stringify(runtimeFocus);
const shadowHost = document.createElement('div'); document.body.append(shadowHost);
const shadow = shadowHost.attachShadow({ mode: 'open' }); const shadowContainer = document.createElement('div');
Object.assign(shadowContainer.style, { width: '800px', height: '600px' }); shadow.append(shadowContainer);
const shadowCanvas = createWorkflowCanvas(shadowContainer, { nodes: [
  { id: 's1', label: 'S1', position: { x: 0, y: 0 } }, { id: 's2', label: 'S2', position: { x: 250, y: 0 } },
], edges: [{ id: 'se', source: 's1', target: 's2' }] }, { jumps: false });
const shadowEdge = shadow.querySelector('[data-edge-id="se"]')!; const before = getComputedStyle(shadowEdge).stroke;
shadowHost.dataset.bhContrast = 'high'; const high = getComputedStyle(shadowEdge).stroke;
shadowHost.removeAttribute('data-bh-contrast'); const restored = getComputedStyle(shadowEdge).stroke;
document.body.dataset.shadow = JSON.stringify({ before, high, restored, text: probe('--bh-color-text') });
document.body.dataset.result = JSON.stringify(reports);
shadowCanvas.destroy(); jump.destroy(); canvas.destroy();
const panelWrapper = document.createElement('div'); Object.assign(panelWrapper.style, { width: '800px', height: '600px' }); document.body.append(panelWrapper);
const panelCanvas = createWorkflowCanvas(panelWrapper, { nodes: [{ id: 'panel-node', label: 'Panel', position: { x: 0, y: 0 } }], edges: [] }, { panel: { mount: () => ({ update() {}, destroy() {} }) } });
panelCanvas.openPanel('panel-node'); const panelClose = panelWrapper.querySelector<HTMLButtonElement>('[data-workflow-detail-panel] button')!; panelClose.focus();
const panelFocus = [];
for (const theme of ['light', 'dark']) {
  document.documentElement.dataset.theme = theme; panelWrapper.removeAttribute('data-bh-contrast'); const panelRoot = panelWrapper.querySelector<HTMLElement>('.graphkit-canvas')!; delete panelRoot.dataset.bhContrast;
  const normalPanel = getComputedStyle(panelClose).outlineWidth; panelWrapper.dataset.bhContrast = 'high'; const highPanel = getComputedStyle(panelClose).outlineWidth;
  panelWrapper.removeAttribute('data-bh-contrast'); panelRoot.dataset.bhContrast = 'high'; const highOnCanvas = getComputedStyle(panelClose).outlineWidth;
  panelFocus.push({ normalPanel, highPanel, highOnCanvas, retained: document.activeElement === panelClose });
}
document.body.dataset.panelFocus = JSON.stringify(panelFocus); panelCanvas.destroy();
const extraWrapper = document.createElement('div'); Object.assign(extraWrapper.style, { width: '800px', height: '600px' }); document.body.append(extraWrapper);
const extraCanvas = createWorkflowCanvas(extraWrapper, { nodes: [{ id: 'x', label: 'X', position: { x: 0, y: 0 } }], edges: [] }, { status: { initial: { loading: false, layoutPending: false, firstLayoutComplete: true, layoutFailure: 'error' }, onRetry() {}, onError() {} } });
const extraFocus = [];
for (const theme of ['light', 'dark']) {
  document.documentElement.dataset.theme = theme;
  for (const name of ['retry', 'shortcuts']) {
    if (name === 'shortcuts') extraCanvas.setHelpOpen(true);
    const item = extraWrapper.querySelector<HTMLElement>(name === 'retry' ? '[data-canvas-layout-failure] button' : '[data-workflow-shortcuts] button')!;
    item.focus(); delete extraWrapper.dataset.bhContrast; const before = getComputedStyle(item).outlineWidth; extraWrapper.dataset.bhContrast = 'high'; const high = getComputedStyle(item).outlineWidth;
    delete extraWrapper.dataset.bhContrast; const after = getComputedStyle(item).outlineWidth; extraFocus.push({ theme, name, before, high, after, retained: document.activeElement === item });
    if (name === 'shortcuts') extraCanvas.setHelpOpen(false);
  }
}
document.body.dataset.extraFocus = JSON.stringify(extraFocus); extraCanvas.destroy();
const panelShadowHost = document.createElement('div'); document.body.append(panelShadowHost); const panelShadow = panelShadowHost.attachShadow({ mode: 'open' });
const shadowPanelMount = document.createElement('div'); Object.assign(shadowPanelMount.style, { width: '800px', height: '600px' }); panelShadow.append(shadowPanelMount);
const shadowPanelCanvas = createWorkflowCanvas(shadowPanelMount, { nodes: [{ id: 'x', label: 'X', position: { x: 0, y: 0 } }], edges: [] }, { panel: { mount: () => ({ update() {}, destroy() {} }) } });
shadowPanelCanvas.openPanel('x'); const shadowClose = panelShadow.querySelector<HTMLButtonElement>('[data-workflow-detail-panel] button')!; shadowClose.focus();
const shadowBefore = getComputedStyle(shadowClose).outlineWidth; panelShadowHost.dataset.bhContrast = 'high'; const shadowHigh = getComputedStyle(shadowClose).outlineWidth;
document.body.dataset.shadowPanelFocus = JSON.stringify({ before: shadowBefore, high: shadowHigh, retained: panelShadow.activeElement === shadowClose }); shadowPanelCanvas.destroy();

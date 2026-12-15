// F23 (story 6-3): responsive detail-panel surface variables and the repeated close-button focus case.
import { createWorkflowCanvas } from '../src/canvas.js';
import { createWorkflowDetailPanel } from '../src/detail-panel.js';
const params = new URLSearchParams(location.search);
const host = document.querySelector<HTMLElement>('#host')!;
const errors: string[] = []; window.addEventListener('error', event => errors.push(event.message));
const insets: number[] = [];
const form = (container: HTMLElement) => { const button = document.createElement('button'); button.textContent = 'Form action'; container.append(button); return { update() {}, destroy() {} }; };
let canvas: ReturnType<typeof createWorkflowCanvas> | undefined; let panel: ReturnType<typeof createWorkflowDetailPanel> | undefined;
if (params.get('part') === 'focus') {
  host.style.cssText = 'width:320px;height:400px';
  panel = createWorkflowDetailPanel(host, { initialNode: { id: 'a' }, headerLook: () => ({ title: 'Focus', kindLabel: 'Item', icon: 'T' }), mount: form });
  host.style.setProperty('--graphkit-focus-outline', '3px solid rgb(9, 8, 7)'); host.style.setProperty('--graphkit-focus-outline-offset', '4px');
} else {
  host.style.cssText = 'width:100vw;height:100vh';
  canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', position: { x: 0, y: 0 }, width: 80, height: 40 }], edges: [] }, { panel: { initialNodeId: 'a', mount: form } });
  canvas.on('panelInset', width => insets.push(width));
}
const close = () => host.querySelector<HTMLButtonElement>('[data-workflow-detail-panel] button')!;
Object.assign(window, { fixture: {
  read() {
    const wrapper = host.querySelector<HTMLElement>('[data-workflow-panel-split]'); const dialog = host.ownerDocument.querySelector<HTMLDialogElement>('[data-workflow-panel-surface]');
    const w = wrapper?.getBoundingClientRect(), d = dialog?.getBoundingClientRect();
    return { innerWidth, wrapperWidth: w?.width ?? null, dialogWidth: d?.width ?? null, dialogLeft: d?.left ?? null, position: dialog ? getComputedStyle(dialog).position : null, modal: dialog?.matches(':modal') ?? null, open: dialog?.open ?? null, ratio: w && d ? d.width / w.width : null, insets: [...insets], errors: [...errors] };
  },
  setVar(name: string, value: string | null) { if (value === null) host.style.removeProperty(name); else host.style.setProperty(name, value); },
  closeState() { const b = close(); return { active: document.activeElement === b, visible: b.matches(':focus-visible'), outline: b.style.outline, computedOffset: getComputedStyle(b).outlineOffset, computedWidth: getComputedStyle(b).outlineWidth }; },
  formButton() { const b = host.querySelector<HTMLElement>('[data-workflow-detail-content] button')!.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; },
  focusForm() { host.querySelector<HTMLElement>('[data-workflow-detail-content] button')!.focus(); },
  focusCloseProgrammatically() { close().focus(); },
  blurAll() { (document.activeElement as HTMLElement | null)?.blur(); },
  destroy() { canvas?.destroy(); panel?.destroy(); },
} });
document.querySelector('#result')!.textContent = 'ready';

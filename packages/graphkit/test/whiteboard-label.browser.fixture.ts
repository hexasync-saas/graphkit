import { createWorkflowWhiteboardSession } from '../src/whiteboard-session.js';
import { bindWorkflowWhiteboardPointer } from '../src/whiteboard-pointer.js';

const root = document.querySelector<HTMLElement>('#host')!;
root.classList.add('graphkit-canvas');
root.innerHTML = '<div data-workflow-scene></div>';
const scene = root.querySelector<HTMLElement>('[data-workflow-scene]')!;
const controls = new Map<string, { label: HTMLLabelElement; checkbox?: HTMLInputElement }>();
for (const kind of ['wrapped', 'for', 'open', 'closed', 'plain'] as const) {
  const host = document.createElement('div'); host.style.cssText = 'height:60px;width:300px'; scene.append(host);
  const container = kind === 'open' || kind === 'closed' ? host.attachShadow({mode:kind}) : host;
  if (kind === 'closed') host.dataset.noDrag = '';
  const label = document.createElement('label'); label.style.cssText = 'display:block;width:250px;height:50px';
  let checkbox: HTMLInputElement | undefined;
  if (kind !== 'plain') { checkbox = document.createElement('input'); checkbox.type = 'checkbox';
    if (kind === 'for') { checkbox.id = 'label-target'; host.append(checkbox); label.htmlFor = checkbox.id; } else label.append(checkbox);
  }
  label.append('Toggle'); container.append(label); controls.set(kind, {label,checkbox});
}
let starts = 0; let hostEvents = 0; let preventPointerDown = false;
document.addEventListener('pointerdown', event => { if (preventPointerDown) event.preventDefault(); }, true);
const session = createWorkflowWhiteboardSession({onCommit: () => 'committed'}); session.setTool('freehand');
session.subscribe(event => { if (event.type === 'start') starts++; });
root.addEventListener('pointerdown', () => hostEvents++);
const binding = bindWorkflowWhiteboardPointer({root,session,screenToFlowPosition:p=>p,onError:error=>{throw error;}});
Object.assign(window, {fixture: {
  point(kind: string) { const rect = controls.get(kind)!.label.getBoundingClientRect(); return {x:rect.left+100,y:rect.top+20}; },
  setPreventPointerDown(value: boolean) { preventPointerDown = value; },
  rectangleMode() { session.setTool('rectangle'); },
  rectanglePreview() { const rect=root.querySelector<SVGRectElement>('[data-whiteboard-preview] rect')!; return { x:Number(rect.getAttribute('x')), y:Number(rect.getAttribute('y')), width:Number(rect.getAttribute('width')), height:Number(rect.getAttribute('height')), painted:rect.isPointInStroke(new DOMPoint(Number(rect.getAttribute('x')),Number(rect.getAttribute('y')))) }; },
  preview() {
    const circle=root.querySelector<SVGCircleElement>('[data-whiteboard-preview] circle');
    const path=root.querySelector<SVGPathElement>('[data-whiteboard-preview] path');
    const swatch=document.createElement('span'); swatch.style.color='var(--bh-color-border-brand)'; document.body.append(swatch);
    const brand=getComputedStyle(swatch).color; swatch.remove();
    return {dot:!!circle, ink:circle ? getComputedStyle(circle).stroke : null, pathInk:path ? getComputedStyle(path).stroke : null, brand,
      dotPainted:circle ? circle.isPointInFill(new DOMPoint(Number(circle.getAttribute('cx')),Number(circle.getAttribute('cy')))) : false};
  },
  read(kind: string) { return {checked:controls.get(kind)!.checkbox?.checked ?? null,starts,hostEvents}; },
  destroy() { binding.destroy(); session.dispose(); },
}});
document.querySelector<HTMLElement>('#result')!.textContent = 'ready';

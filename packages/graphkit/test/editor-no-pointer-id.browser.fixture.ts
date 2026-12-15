import { installWorkflowEditorInteractions } from '../src/editor-interactions.js';

const root = document.querySelector<HTMLElement>('#host')!;
const source = document.createElement('button'); source.textContent = 'Palette';
Object.assign(source.style, { position: 'fixed', left: '10px', top: '10px', width: '60px', height: '40px', zIndex: '10' }); document.body.append(source);
const mode = location.search; const errors: string[] = []; let drops = 0; let observed = 0; let cancels = 0;
window.addEventListener('error', event => { errors.push(event.message); event.preventDefault(); });
root.addEventListener('pointercancel', () => cancels++);
const editor = installWorkflowEditorInteractions({
  root, canvas: { getSelectedNodes: () => [], screenToFlowPosition: point => point },
  actions: () => { if (mode.includes('longpress')) document.body.dispatchEvent(new MouseEvent('pointerup', { bubbles: true })); return [{ id: 'one', label: 'One', run() {} }]; },
  onDrop: () => { drops++; return 'committed'; }, onError: error => errors.push(String(error)),
});
document.addEventListener('pointermove', () => observed++);
editor.bindTouchSource(source, { payload: () => ({ version: 1, type: 'step' }) });
Object.assign(window, { probe: {
  idle() { const event = new MouseEvent('pointermove', { bubbles: true, cancelable: true, clientX: 30, clientY: 20 }); document.body.dispatchEvent(event); return { prevented: event.defaultPrevented, observed, errors: [...errors] }; },
  fakeHold() { const event = new MouseEvent('pointerdown', { bubbles: true, cancelable: true }); Object.defineProperty(event, 'pointerType', { value: 'touch' }); root.dispatchEvent(event); return { prevented: event.defaultPrevented }; },
  fakeSource() { const down = new MouseEvent('pointerdown', { bubbles: true, cancelable: true }); Object.defineProperty(down, 'pointerType', { value: 'touch' }); source.dispatchEvent(down); document.body.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 100, clientY: 100 })); root.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientX: 100, clientY: 100 })); },
  state() { return { drops, cancels, menu: !!document.querySelector('[role=menu]'), errors: [...errors] }; },
  destroy() { editor.destroy(); },
} });
document.querySelector('#result')!.textContent = 'ready';

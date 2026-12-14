import { createWorkflowWhiteboardSession } from '../src/whiteboard-session.js';
import { bindWorkflowWhiteboardPointer } from '../src/whiteboard-pointer.js';

const root = document.querySelector<HTMLElement>('#host')!;
root.innerHTML = '<div data-workflow-scene></div>';
const errors: string[] = []; const seen: string[] = []; const outcomes: string[] = [];
let moves = 0; let downs = 0; let abort: AbortSignal | undefined; let finish: ((value: 'committed') => void) | undefined;
for (const type of ['pointerdown', 'pointermove', 'pointerup', 'lostpointercapture']) root.addEventListener(type, () => seen.push(type));
const session = createWorkflowWhiteboardSession({ onCommit: (_gesture, signal) => { abort = signal; return new Promise(resolve => { finish = resolve; }); } });
session.subscribe(event => { if (event.type === 'end') outcomes.push(event.outcome ?? ''); });
const binding = bindWorkflowWhiteboardPointer({ root, session, screenToFlowPosition: point => point, onError: error => errors.push(String(error)) });
root.addEventListener('pointermove', () => moves++); root.addEventListener('pointerdown', () => downs++);
Object.assign(window, { probe: {
  invalidDown() {
    session.setTool('freehand'); const event = new MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 }); root.dispatchEvent(event);
    return { prevented: event.defaultPrevented, downs, active: session.getState(), errors: [...errors] };
  },
  idle(type: string) {
    const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: 10, clientY: 20 }); root.dispatchEvent(event);
    return { prevented: event.defaultPrevented, moves, errors: [...errors], seen: [...seen] };
  },
  startPending() { session.setTool('freehand'); },
  pending(type: string) {
    const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: 40, clientY: 40 }); root.dispatchEvent(event);
    return { prevented: event.defaultPrevented, moves, aborted: abort?.aborted, errors: [...errors], outcomes: [...outcomes], seen: [...seen] };
  },
  finish() { finish?.('committed'); },
  state() { return { aborted: abort?.aborted, errors: [...errors], outcomes: [...outcomes] }; },
  destroy() { binding.destroy(); session.dispose(); },
} });
document.querySelector('#result')!.textContent = 'ready';

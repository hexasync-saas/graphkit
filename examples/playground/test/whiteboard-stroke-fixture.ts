import '@beehexa/design-tokens/css';
import { createWorkflowWhiteboardSession, bindWorkflowWhiteboardPointer } from '../../../packages/graphkit/src/index.js';

const root = document.querySelector<HTMLElement>('#canvas')!;
root.style.setProperty('--bh-border-width-selected', '5px');
const scene = document.createElement('div');
scene.dataset.workflowScene = '';
root.append(scene);
const session = createWorkflowWhiteboardSession({ onCommit: () => 'committed' });
bindWorkflowWhiteboardPointer({ root, session, screenToFlowPosition: point => point, onError: error => { throw error; } });
Object.assign(window, { whiteboardStrokeProbe: { session, scene } });

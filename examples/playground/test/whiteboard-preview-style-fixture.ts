import '@beehexa/design-tokens/css';
import { createGraphState, createWorkflowWhiteboard, bindWorkflowWhiteboardPointer, type WorkflowCanvasNode, type WorkflowCanvasEdge } from '../../../packages/graphkit/src/index.js';

const root = document.querySelector<HTMLElement>('#canvas')!;
const scene = document.createElement('div'); scene.dataset.workflowScene = ''; root.append(scene);
const state = createGraphState<WorkflowCanvasNode, WorkflowCanvasEdge>({ nodes: [], edges: [] });
let style = { tone: 'yellow' as const, strokeWidth: 8 }; let calls = 0;
const session = createWorkflowWhiteboard({ state, bounds: () => null, createId: () => 'annotation', request: () => 'accept', confirmErase: () => true, annotationStyle: () => { calls++; return style; } });
bindWorkflowWhiteboardPointer({ root, session, screenToFlowPosition: point => point, onError: error => { throw error; } });
Object.assign(window, { previewStyleProbe: { session, state, calls: () => calls, changeStyle: () => { style = {tone: 'yellow', strokeWidth: 3}; } } });

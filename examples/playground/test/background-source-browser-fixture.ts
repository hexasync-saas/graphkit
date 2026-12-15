import { createWorkflowCanvasBackground } from '@beehexa/graphkit';
const layer = createWorkflowCanvasBackground(document, { pattern: 'dots', spacing: [30, 50], size: 6, offset: { x: 4, y: -3 }, color: 'red', anchor: 'vue-flow' });
document.querySelector('#canvas')!.append(layer.element); layer.update({ x: -45, y: 23, zoom: 2 });
Object.assign(window, { backgroundSource: layer, createWorkflowCanvasBackground });

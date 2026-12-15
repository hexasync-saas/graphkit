// Records each canvas the unmodified demo hosts create, so the browser test can read the model.
import { createWorkflowCanvas as create } from '../../../packages/graphkit/src/index.js';
export * from '../../../packages/graphkit/src/index.js';
export const createdCanvases: { container: HTMLElement; canvas: ReturnType<typeof create> }[] = [];
export const createWorkflowCanvas: typeof create = (container, graph, options) => {
  const canvas = create(container, graph, options);
  createdCanvases.push({ container, canvas });
  return canvas;
};

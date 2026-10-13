import type { WorkflowRendererNode, WorkflowRendererPoint } from './rendererScene.js';

/** Native renderers report world positions; portable node design is workflow-local. */
export const projectRendererNodeDesignPosition = (
  node: Pick<WorkflowRendererNode, 'bounds' | 'localBounds' | 'designState'>,
  worldX: number,
  worldY: number,
): WorkflowRendererPoint => {
  const local = node.localBounds;
  return local === undefined
    ? { x: worldX, y: worldY }
    : {
      x: local.x + (worldX - node.bounds.x),
      y: local.y + (worldY - node.bounds.y),
    };
};

import { compile, defineWorkflowDesign, prepareDesignerYamlDocumentImport, createWorkflowDesignerFacade, defineWorkflowInteractionHandlers } from '@beehexa/workflow-designer-core';
import workflow from './workflow.json' with { type: 'json' };
const load = async name => {
  const response = await fetch(new URL(name, import.meta.url));
  if (!response.ok) throw new Error(name + ': ' + response.status);
  const parsed = prepareDesignerYamlDocumentImport(new Uint8Array(await response.arrayBuffer()));
  if (!parsed.ok) throw new Error(name + ': ' + parsed.diagnostics[0].safeMessage);
  return parsed.value;
};
const design = defineWorkflowDesign(await load('./workflow-design.json'));
const result = await compile({ profile: await load('./designer.yaml'), workflow, design, registrations: [] });
if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
const scene = result.scene, handlers = defineWorkflowInteractionHandlers({});
const designer = createWorkflowDesignerFacade({
  initialDesign: design, handlers,
  topology: { nodes: scene.nodes.map(n => ({ workflowPath: n.workflowPath, nodeId: n.id })), edges: scene.routes.map(e => ({ workflowPath: e.workflowPath, edgeId: e.id })), workflows: [] },
  layoutRequest: {
    scene: { workflowPath: scene.workflowPath, workflows: [{ workflowPath: scene.workflowPath, entryStepIdentity: 'start' }], groups: [], nodes: scene.nodes.map(n => ({ id: n.id, workflowPath: n.workflowPath, size: n.bounds })), routes: scene.routes },
    options: { direction: 'right', horizontalGap: 80, verticalGap: 40, workflowPadding: 24, groupPadding: 16, maxOperations: 100000 },
  },
  navigationRequest: { scene, viewport: design.viewport, selection: scene.selection, diagnostics: [], preferences: scene.preferences,
    semanticZoom: { overviewBelow: 0.3, detailAt: 0.75 }, options: { maxOperations: 100000, maxOverscan: 128 } },
  capabilities: { moveNode: false, resizeNode: false, editWaypoints: false, editNodeStyle: false, editEdgeStyle: false, collapseWorkflow: false },
});
export { workflow, scene, designer, handlers };

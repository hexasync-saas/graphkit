import type { HexasyncIdentityBindings } from '../hexasyncBindings.js';
import type { FrontendWorkflowCatalogBindings } from '../frontendWorkflowDefinitionAdapter.js';
import type { WorkerStageCatalogBindings } from '../workerWorkflowDefinitionAdapter.js';

export const identityBindings: HexasyncIdentityBindings = {
  identitySegment: value => value.trim() === '' ? undefined : { value },
};
const workerStages = [
  { key: 'prePullSteps', label: 'Pre Pull' }, { key: 'pullSteps', label: 'Pull' },
  { key: 'postPullSteps', label: 'Post Pull' }, { key: 'prePushSteps', label: 'Pre Push' },
  { key: 'pushSteps', label: 'Push' }, { key: 'postPushSteps', label: 'Post Push' },
];
export const workerBindings: WorkerStageCatalogBindings = {
  stagesPresent: (collection, component) => workerStages.filter(stage =>
    stage.key.toLowerCase().includes(collection === 'pushers' ? 'push' : 'pull') && Array.isArray(component[stage.key])),
};
const frontendTitles = {
  creationSteps: 'Creation', authorizationSteps: 'Authorization', authorizationCallbackSteps: 'Authorization Callback',
  preRequestSteps: 'Pre Request', requestSteps: 'Request', postRequestSteps: 'Post Request',
};
export const frontendBindings: FrontendWorkflowCatalogBindings = {
  FRONTEND_WORKFLOW_TITLES: frontendTitles,
  workflowsPresent: document => Object.keys(frontendTitles).filter(key => Array.isArray(document[key])),
};

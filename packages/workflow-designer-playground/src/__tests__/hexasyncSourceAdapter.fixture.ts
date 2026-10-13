import {
  adaptFrontendWorkflowDefinitions,
  adaptVnextWorkflowDefinition,
  adaptWorkerWorkflowDefinitions,
  type FrontendWorkflowDefinitionAdapterInput,
  type VnextWorkflowDefinitionAdapterInput,
  type WorkerWorkflowDefinitionAdapterInput,
} from '@beehexa/workflow-designer-sources/hexasync';
import type {
  WorkflowDefinition,
} from '@beehexa/workflow-designer-core';
import type {
  WorkflowSourceAdapter,
  WorkflowSourceFixture,
} from '../index.js';
// The playground owns its injected test catalogs; converters remain public package imports.
const identityBindings: VnextWorkflowDefinitionAdapterInput['bindings'] = {
  identitySegment: value => value.trim() === '' ? undefined : { value },
};
const workerStages = [
  { key: 'prePullSteps', label: 'Pre Pull' }, { key: 'pullSteps', label: 'Pull' },
  { key: 'postPullSteps', label: 'Post Pull' }, { key: 'prePushSteps', label: 'Pre Push' },
  { key: 'pushSteps', label: 'Push' }, { key: 'postPushSteps', label: 'Post Push' },
];
const workerBindings: WorkerWorkflowDefinitionAdapterInput['bindings'] = {
  stagesPresent: (collection, component) => workerStages.filter(stage =>
    stage.key.toLowerCase().includes(collection === 'pushers' ? 'push' : 'pull') && Array.isArray(component[stage.key])),
};
const frontendTitles = {
  appRegistrationSteps: 'App Registration',
  authorizationSteps: 'Authorization',
  authorizationCallbackSteps: 'Authorization Callback',
  installStandaloneCallbackSteps: 'Install Standalone Callback',
  setupSteps: 'Profile Setup',
  creationSteps: 'Profile Creation',
};
const frontendBindings: FrontendWorkflowDefinitionAdapterInput['bindings'] = {
  FRONTEND_WORKFLOW_TITLES: frontendTitles,
  workflowsPresent: document => Object.keys(frontendTitles).filter(key =>
    Array.isArray(document[key]) && document[key].length > 0),
};

const combineDefinitions = (
  workflows: readonly WorkflowDefinition[],
): WorkflowDefinition => {
  const first = workflows[0];
  if (first === undefined) throw new TypeError('The HexaSync source does not declare a supported workflow.');
  if (workflows.length === 1) return first;
  return {
    ...first,
    subWorkflows: [...(first.subWorkflows ?? []), ...workflows.slice(1)],
  };
};

export const hexasyncSourceAdapter: WorkflowSourceAdapter = (
  fixture: WorkflowSourceFixture,
) => {
  if (fixture.dialect === 'legacy-worker') {
    const adapted = adaptWorkerWorkflowDefinitions({
      bindings: workerBindings,
      collection: fixture.collection === 'pushers' ? 'pushers' : 'pullers',
      component: fixture.source,
      componentId: typeof fixture.source.id === 'string' ? fixture.source.id : fixture.id,
    });
    return {
      workflow: combineDefinitions(adapted.workflows),
      routingOptions: {},
      diagnostics: adapted.diagnostics,
    };
  }
  if (fixture.dialect === 'dashboard-frontend') {
    const adapted = adaptFrontendWorkflowDefinitions({
      bindings: frontendBindings,
      surface: fixture.collection === 'templates' ? 'template' : 'connector',
      document: fixture.source,
      documentId: typeof fixture.source.id === 'string' ? fixture.source.id : fixture.id,
    });
    return {
      workflow: combineDefinitions(adapted.workflows),
      routingOptions: {},
      diagnostics: adapted.diagnostics,
    };
  }
  if (fixture.dialect === 'hexasync-workflows') {
    return adaptVnextWorkflowDefinition({
      bindings: identityBindings,
      workflow: fixture.source,
      metadata: (fixture.metadata ?? []) as unknown as VnextWorkflowDefinitionAdapterInput['metadata'],
    });
  }
  throw new TypeError(`Unsupported HexaSync source dialect '${fixture.dialect}'.`);
};

import { createHostRegistrationRegistry } from '@beehexa/workflow-designer-model';
import { type ContentContext } from '@beehexa/workflow-designer-core';
import { createVanillaWorkflowRenderer } from '@beehexa/workflow-designer-vanilla';
import { registerConsumer } from './consumer-registration.js';
import { workflow, scene, designer, handlers } from './shared/configuration.js';

const registry = createHostRegistrationRegistry<ContentContext>();
const originalBytes = JSON.stringify(workflow);
const sourceEdits = new Map<string, string>();
const writeBack = (context: ContentContext) => {
  // The consumer owns its source/persistence adapter. Designer receives only readonly context.
  const identity = context.sourceStep.id ?? context.sourceStep.key;
  if (identity === undefined) throw new Error('Consumer step has no identity');
  sourceEdits.set(identity, 'consumer-approved edit');
  document.querySelector('#result')!.textContent = JSON.stringify([...sourceEdits]);
};
const readonly = await registerConsumer(registry, '/viewer', writeBack, false);
const editable = await registerConsumer(registry, '/editor', writeBack, true);
const viewer = document.querySelector<HTMLElement>('#viewer')!;
const editor = document.querySelector<HTMLElement>('#editor')!;
const view = createVanillaWorkflowRenderer({ container: viewer, scene, workflow, designer, handlers, hostRegistration: readonly.lease });
const edit = createVanillaWorkflowRenderer({ container: editor, scene, workflow, designer, handlers, hostRegistration: editable.lease });
const cached = editable.lease.getBusinessActions()[0]!;
document.querySelector<HTMLButtonElement>('#revoke')!.onclick = () => editable.dispose();
Object.assign(window, {
  integrationSmoke: {
    inspect: () => ({
      readonlyButtons: [...viewer.querySelectorAll('button')].filter(button => button.textContent === 'Edit step').length,
      editableButtons: [...editor.querySelectorAll('button')].filter(button => button.textContent === 'Edit step').length,
      edits: [...sourceEdits],
      sourceUntouched: originalBytes === JSON.stringify(workflow),
      active: editable.lease.isActive(),
    }),
    invokeCached: () => cached.invoke({} as ContentContext),
    dispose: () => { view.dispose(); edit.dispose(); readonly.dispose(); editable.dispose(); registry.dispose(); designer.dispose(); },
  },
});

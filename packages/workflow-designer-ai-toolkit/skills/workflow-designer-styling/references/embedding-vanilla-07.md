<!-- Canonical source: bwd://docs/embedding-vanilla; section 7 -->
### Copyable generic consumer registration

Install the supplied local Model tarball with `npm install --ignore-scripts ./artifacts/workflow-designer-model.tgz`. Save the complete unit as `consumer-registration.ts` in your own TypeScript ESM app; it imports only installed public contracts. Compile with `tsc --strict --target ES2022 --module NodeNext --moduleResolution NodeNext consumer-registration.ts`. No vendor checkout, native product dependency or framework peer is required for this unit. The module creates an inert registry; call `registerConsumer` with the route you actually own, your own adapter callback and an explicit `stepEditing` opt-in, handle refusal, and dispose at unmount/teardown. With `stepEditing: false`, the action remains registered metadata but cannot appear or invoke through the lease.

```ts
import {
  HOST_REGISTRATION_PROTOCOL_VERSION,
  createHostRegistrationRegistry,
  type HostRegistrationRegistry,
} from '@beehexa/workflow-designer-model';

export const STEP_EDIT_CAPABILITY = 'consumer.step-edit.v1';

export async function registerConsumer<TContext>(
  registry: HostRegistrationRegistry<TContext>,
  routeId: string,
  writeBack: (context: TContext) => unknown,
  stepEditing: boolean,
) {
  const identity = {
    hostId: 'consumer-app', routeId, adapterId: 'consumer-adapter',
    protocolVersion: HOST_REGISTRATION_PROTOCOL_VERSION,
  };
  const registered = registry.register({
    hostId: identity.hostId,
    routeId: identity.routeId,
    protocolVersion: identity.protocolVersion,
    adapter: {
      id: identity.adapterId,
      protocolVersion: identity.protocolVersion,
      capabilities: stepEditing ? [STEP_EDIT_CAPABILITY] : [],
      handshake: request => {
        // Acknowledge only the route this adapter actually owns.
        if (request.hostId !== identity.hostId || request.routeId !== identity.routeId
          || request.adapterId !== identity.adapterId
          || request.protocolVersion !== identity.protocolVersion) {
          throw new Error('Consumer adapter identity mismatch');
        }
        return { ...identity };
      },
    },
    businessActions: [{
      id: 'edit-step', label: 'Edit step', requiredCapability: STEP_EDIT_CAPABILITY,
      handler: writeBack,
    }],
  });
  if (!registered.ok) throw new Error(registered.diagnostic.code);
  try {
    const activated = await registry.activate(identity);
    if (!activated.ok) throw new Error(activated.diagnostic.code);
    const metadata = registry.lookup(identity.hostId, identity.routeId);
    if (metadata === undefined) throw new Error('Consumer route disappeared');
    return {
      metadata,
      lease: activated.lease,
      dispose: () => {
        activated.lease.dispose();
        registered.registration.dispose();
      },
    };
  } catch (error) {
    registered.registration.dispose();
    throw error;
  }
}

// A standalone in-process host owns this registry and disposes it at application teardown.
// A host sharing an extension-owned registry instead passes that registry to registerConsumer.
export const consumerRegistry = createHostRegistrationRegistry<unknown>();
```

For a renderer use `createHostRegistrationRegistry<ContentContext>()`, importing [`ContentContext`](bwd://docs/glossary#content-context "The renderer-neutral context delivered with selected content.") from Core, and pass the returned `lease` as `hostRegistration` to `VueWorkflowRenderer`, `ReactWorkflowRenderer` or `createVanillaWorkflowRenderer`. This chapter's vanilla mount supplies the scene, workflow, facade and handlers independently. In VS Code, discover `beehexa-corp.workflow-designer-vscode` via `vscode.extensions.getExtension(id)`, await `activate()`, check the exported `apiVersion === 1`, compatible `versionStatus` and `hostRegistrations` API, and use that registry rather than a private global. A missing extension/API is a consumer discovery failure: no registry call happened, so do not fabricate a registry diagnostic. The extension owns/disposes its registry; each consumer owns only its returned handle/lease.


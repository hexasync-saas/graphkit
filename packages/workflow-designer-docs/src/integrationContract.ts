// One copyable registration unit, rendered into the existing consumer chapter and executed from it.
const registrationExample = String.raw`import {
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
export const consumerRegistry = createHostRegistrationRegistry<unknown>();`;

export const renderIntegrationContract = (): string => `## Public host integration contract

The consumer owns its host, routes and adapters. No product, repository, route or directory belonging to the supplier is an integration requirement. The public entry is \`@beehexa/workflow-designer-model\`: \`createHostRegistrationRegistry<TContext, TTrustedSource>()\`, \`HostRegistration\`, \`HostRegistrationRegistry\`, and the lease/result types. Creating a registry installs no globals and activates no surface. Registries are isolated; registrations in one do not authorize another. Compiler \`DesignerRegistration\` metadata and executable content registries are separate contracts, not activation leases.

### Identity, capabilities and versions

- \`hostId\` and \`routeId\` are nonblank exact strings supplied by the consumer. Their tuple owns one route; there is no path matching, URL normalization, trimming, directory discovery or default host. \`adapter.id\` identifies the consumer adapter; activation must name it exactly.
- \`HOST_REGISTRATION_PROTOCOL_VERSION\` is \`1\`. Registration, adapter and activation must all use that version. Unsupported integer versions can register as metadata, but activation refuses before handshake. This protocol is independent of package versions, the compiler protocol and MCP's protocol revision.
- \`adapter.capabilities\` is a unique list of nonblank opaque strings (maximum \`HOST_REGISTRATION_MAX_CAPABILITIES = 128\`). There is no separate numeric capability-version field or built-in step-edit permission. A consumer versions its own agreed capability names, as \`consumer.step-edit.v1\` does below; names are not parsed or upgraded by Designer.
- \`businessActions\` is optional (maximum \`HOST_REGISTRATION_MAX_BUSINESS_ACTIONS = 128\`); each action has a unique nonblank \`id\`, nonblank \`label\`, exact \`requiredCapability\` and trusted \`handler\`. Only actions whose required capability is declared appear on the active lease. Registration snapshots declarations; changing the original arrays later grants nothing.
- Declaration fields and acknowledgement identity fields must be own data properties. Inherited fields, accessors, sparse lists, duplicate capabilities/actions and malformed declarations are refused without executing accessors. \`trustedSource\`, when provided, is an opaque caller-owned reference, not a deep-frozen clone or a sandbox.

### Activation and duplicate policy

\`register\` returns \`{ ok: true, registration }\` or \`{ ok: false, diagnostic: { code } }\`. It does not grant action authority. \`activate({ hostId, routeId, adapterId, protocolVersion })\` returns a Promise of an active lease or the same diagnostic shape. The adapter receives a frozen exact four-field identity and must acknowledge all four as own data properties, synchronously or asynchronously. There is no handshake timeout: a pending adapter remains pending until it settles or ownership is revoked. The consumer decides when its adapter is actually ready; acknowledgement alone does not mount a renderer or persist data.

A second valid registration for the same host/route returns \`DESIGNER_HOST_REGISTRATION_DUPLICATE\`, marks the existing route conflicted and immediately revokes its leases and pending activations. First-wins and last-wins are both forbidden. Disposing the rejected attempt is not a recovery option because it owns no handle. Dispose the original successful registration, then explicitly register and activate the chosen owner again. Other routes are unaffected. A duplicate while a handshake is pending resolves that activation as \`DESIGNER_HOST_REGISTRATION_INACTIVE\`.

### Lookup and disposal

\`lookup(hostId, routeId)\` returns frozen metadata or \`undefined\`; it exposes no handshake, handler or action authority. Metadata can still exist for a conflicted or unsupported route, so lookup is not proof of successful activation. Only an active lease authorizes actions. \`lease.isActive()\`, \`lease.getBusinessActions()\` and \`lease.subscribe(listener)\` let the surface observe revocation. Subscriptions report revocation, not an initial snapshot; a throwing observer does not prevent other observers from receiving it.

Disposing a subscription removes its observer. Disposing a lease revokes only that lease (registration remains and may activate again). Disposing the successful registration removes its lookup metadata, revokes every owned lease and cancels pending activation promptly, even if its handshake never settles. Disposing the registry revokes everything and permanently refuses registration/activation. All disposal is idempotent. Revoked leases return no actions; an action cached before revocation throws \`Host registration action is inactive or revoked.\` rather than invoking consumer code. That local invocation error is not a seventh registry diagnostic.

### Copyable generic consumer registration

Install the supplied local Model tarball with \`npm install --ignore-scripts ./artifacts/workflow-designer-model.tgz\`. Save the complete unit as \`consumer-registration.ts\` in your own TypeScript ESM app; it imports only installed public contracts. Compile with \`tsc --strict --target ES2022 --module NodeNext --moduleResolution NodeNext consumer-registration.ts\`. No vendor checkout, native product dependency or framework peer is required for this unit. The module creates an inert registry; call \`registerConsumer\` with the route you actually own, your own adapter callback and an explicit \`stepEditing\` opt-in, handle refusal, and dispose at unmount/teardown. With \`stepEditing: false\`, the action remains registered metadata but cannot appear or invoke through the lease.

\`\`\`ts
${registrationExample}
\`\`\`

For a renderer use \`createHostRegistrationRegistry<ContentContext>()\`, importing \`ContentContext\` from Core, and pass the returned \`lease\` as \`hostRegistration\` to \`VueWorkflowRenderer\`, \`ReactWorkflowRenderer\` or \`createVanillaWorkflowRenderer\`. This chapter's vanilla mount supplies the scene, workflow, facade and handlers independently. In VS Code, discover \`beehexa-corp.workflow-designer-vscode\` via \`vscode.extensions.getExtension(id)\`, await \`activate()\`, check the exported \`apiVersion === 1\`, compatible \`versionStatus\` and \`hostRegistrations\` API, and use that registry rather than a private global. A missing extension/API is a consumer discovery failure: no registry call happened, so do not fabricate a registry diagnostic. The extension owns/disposes its registry; each consumer owns only its returned handle/lease.

### Step editing and writeback boundary

Step-editing affordances appear only when the consumer declares the capability required by its registered edit action and supplies a successfully activated lease. An unregistered, unsupported, undeclared or revoked action has no edit button. The consumer's adapter callback owns any form, validation, source update and persistence. Writeback is always the consumer's adapter and never Designer writeback: the registry and renderer cannot infer a product schema or commit semantic changes to consumer sources. Trusted handlers run with consumer privileges; this is not a plugin sandbox. Consumer exceptions are not rewritten into registry diagnostic codes.

Playground's own Designer Profile and WorkflowDesign authoring changes its local configuration/design model; it is **not** a writeback path to another product's workflow source. The product's release does not depend on any consumer adopting it, migrating a route, removing legacy code or providing an adoption record. Release-cohort compatibility (BOM identity) and scene/visual parity remain binding and unaffected by that independence.

### Every registration failure

Registry failures contain only the stable code, not arbitrary thrown adapter data. Check \`ok\` before reading \`registration\` or \`lease\`.

| Code | Trigger / precedence | Consumer recovery |
| --- | --- | --- |
| \`DESIGNER_HOST_REGISTRATION_INVALID\` | Malformed registration/activation, accessor/inherited declaration, duplicate internal capability/action or exceeded declaration limit. | Supply own data properties, nonblank exact identities, unique bounded lists and callable handshake/handlers. |
| \`DESIGNER_HOST_REGISTRATION_MISSING\` | Valid activation has no exact host/route owner. | Register the intended tuple in this same registry before activating. |
| \`DESIGNER_HOST_REGISTRATION_DUPLICATE\` | A second valid declaration claims an owned tuple, or activation targets its now-conflicted route. Checked before protocol compatibility. | Dispose the original successful owner, then register and activate exactly one chosen adapter. |
| \`DESIGNER_HOST_REGISTRATION_PROTOCOL_INCOMPATIBLE\` | Registration, adapter or activation protocol is not 1, or activation names the wrong adapter. No handshake runs. | Align all three protocol values and the exact adapter ID; dispose/re-register changed declarations. |
| \`DESIGNER_HOST_REGISTRATION_HANDSHAKE_FAILED\` | Handshake throws/rejects or acknowledgement lacks any exact own-data identity field. | Make the owned adapter ready and return the exact frozen request identity as data; retry activation only while ownership remains. |
| \`DESIGNER_HOST_REGISTRATION_INACTIVE\` | Registry already disposed, or ownership is disposed/conflicted/replaced while handshake is pending or acknowledgement is checked. Revocation wins over handshake failure. | For a live registry, register a current owner and activate anew; a disposed registry needs a new registry. Never reuse a revoked lease. |

The same codes have direct entries in the [diagnostic reference](bwd://docs/diagnostics-reference) and [troubleshooting](bwd://docs/troubleshooting). This contract adds no adoption probe or privileged consumer route.
`;

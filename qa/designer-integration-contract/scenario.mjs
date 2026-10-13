import assert from 'node:assert/strict';
import {
  createHostRegistrationRegistry,
  HOST_REGISTRATION_PROTOCOL_VERSION as protocolVersion,
} from '@beehexa/workflow-designer-model';
import { registerConsumer, consumerRegistry, STEP_EDIT_CAPABILITY } from './consumer-registration.js';

const diagnostics = new Set();
const refuse = (result, suffix) => {
  assert.equal(result.ok, false);
  assert.equal(result.diagnostic.code, `DESIGNER_HOST_REGISTRATION_${suffix}`);
  diagnostics.add(result.diagnostic.code);
};
const identity = { hostId: 'generic-consumer', routeId: '/editor', adapterId: 'generic-adapter', protocolVersion };
const declaration = (overrides = {}) => ({
  hostId: identity.hostId, routeId: identity.routeId, protocolVersion,
  adapter: { id: identity.adapterId, protocolVersion, capabilities: [STEP_EDIT_CAPABILITY], handshake: request => {
    assert.deepEqual(request, identity);
    assert.equal(Object.isFrozen(request), true);
    return { ...request };
  } },
  ...overrides,
});
const registry = createHostRegistrationRegistry();
refuse(registry.register(declaration({ hostId: '' })), 'INVALID');
let accessorCalls = 0;
const accessor = declaration();
Object.defineProperty(accessor, 'hostId', { get: () => { accessorCalls++; return identity.hostId; } });
refuse(registry.register(accessor), 'INVALID');
assert.equal(accessorCalls, 0);
refuse(await registry.activate(identity), 'MISSING');
const owner = registry.register(declaration());
assert.equal(owner.ok, true);
const metadata = registry.lookup(identity.hostId, identity.routeId);
assert.equal(Object.isFrozen(metadata), true);
assert.equal('handshake' in metadata.adapter, false);
const active = await registry.activate(identity);
assert.equal(active.ok, true);
assert.equal(active.lease.isActive(), true);
refuse(await registry.activate({ ...identity, adapterId: 'wrong' }), 'PROTOCOL_INCOMPATIBLE');
refuse(await registry.activate({ ...identity, protocolVersion: 2 }), 'PROTOCOL_INCOMPATIBLE');
refuse(registry.register(declaration()), 'DUPLICATE');
assert.equal(active.lease.isActive(), false);
assert.notEqual(registry.lookup(identity.hostId, identity.routeId), undefined);
refuse(await registry.activate(identity), 'DUPLICATE');
owner.registration.dispose();
assert.equal(registry.lookup(identity.hostId, identity.routeId), undefined);
const recovered = registry.register(declaration());
assert.equal(recovered.ok, true);
assert.equal((await registry.activate(identity)).ok, true);
recovered.registration.dispose();

for (const site of ['registration', 'adapter']) {
  let calls = 0;
  const input = declaration();
  input.adapter.handshake = () => { calls++; return identity; };
  if (site === 'registration') input.protocolVersion = 2;
  else input.adapter.protocolVersion = 2;
  const registered = registry.register(input);
  assert.equal(registered.ok, true);
  refuse(await registry.activate(identity), 'PROTOCOL_INCOMPATIBLE');
  assert.equal(calls, 0);
  registered.registration.dispose();
}
for (const handshake of [
  () => { throw new Error('private consumer detail'); },
  () => Promise.reject(new Error('private consumer detail')),
  () => ({ ...identity, routeId: '/wrong' }),
  () => Object.create(identity),
]) {
  const registered = registry.register(declaration({ adapter: { id: identity.adapterId, protocolVersion, capabilities: [], handshake } }));
  assert.equal(registered.ok, true);
  const result = await registry.activate(identity);
  refuse(result, 'HANDSHAKE_FAILED');
  assert.deepEqual(Object.keys(result.diagnostic), ['code']);
  registered.registration.dispose();
}
for (const revoke of ['owner', 'duplicate', 'registry']) {
  const pendingRegistry = createHostRegistrationRegistry();
  const registered = pendingRegistry.register(declaration({ adapter: { id: identity.adapterId, protocolVersion, capabilities: [], handshake: () => new Promise(() => {}) } }));
  assert.equal(registered.ok, true);
  const pending = pendingRegistry.activate(identity);
  if (revoke === 'owner') registered.registration.dispose();
  else if (revoke === 'duplicate') refuse(pendingRegistry.register(declaration()), 'DUPLICATE');
  else pendingRegistry.dispose();
  refuse(await pending, 'INACTIVE');
  pendingRegistry.dispose();
}
let writes = 0;
const writeBack = context => { writes++; return context.stepId; };
const readonly = await registerConsumer(registry, '/readonly', writeBack, false);
assert.equal(readonly.metadata.businessActions[0].requiredCapability, STEP_EDIT_CAPABILITY);
assert.deepEqual(readonly.metadata.adapter.capabilities, []);
assert.deepEqual(readonly.lease.getBusinessActions(), []);
const editable = await registerConsumer(registry, '/editable', writeBack, true);
assert.deepEqual(editable.metadata.adapter.capabilities, [STEP_EDIT_CAPABILITY]);
const action = editable.lease.getBusinessActions()[0];
assert.equal(action.invoke({ stepId: 'one' }), 'one');
assert.equal(writes, 1);
let notifications = 0;
editable.lease.subscribe(() => { throw new Error('observer failed'); });
editable.lease.subscribe(() => { notifications++; });
editable.dispose();
editable.dispose();
assert.equal(notifications, 1);
assert.deepEqual(editable.lease.getBusinessActions(), []);
assert.throws(() => action.invoke({ stepId: 'two' }), /inactive or revoked/);
assert.equal(writes, 1);
readonly.dispose();
registry.dispose();
refuse(registry.register(declaration()), 'INACTIVE');
refuse(await registry.activate(identity), 'INACTIVE');
assert.equal(registry.lookup(identity.hostId, identity.routeId), undefined);
consumerRegistry.dispose();
assert.equal(diagnostics.size, 6);
console.log(JSON.stringify({ passed: true, diagnostics: [...diagnostics].sort(), handshake: 'exact frozen identity', duplicateRecovery: true, pendingRevocations: ['owner', 'duplicate', 'registry'], lookup: 'metadata only, removed on disposal', capability: 'absent/declared', writes, revocationNotifications: notifications }));

const vscode = require('vscode');

async function run() {
  const extension = vscode.extensions.getExtension('beehexa-corp.workflow-designer-vscode');
  if (!extension) throw new Error('The packaged Workflow Designer extension was not discovered.');

  const api = await extension.activate();
  if (api?.versionStatus?.status !== 'compatible') {
    throw new Error('The installed extension reported an incompatible release cohort.');
  }
  if (!api?.hostRegistrations) {
    throw new Error('The installed extension API did not expose hostRegistrations.');
  }

  const invokedContexts = [];
  const identity = {
    hostId: 'installed-vscode-smoke',
    routeId: '/workflow/editor',
    adapterId: 'installed-vscode-smoke-adapter',
    protocolVersion: 1,
  };
  const registered = api.hostRegistrations.register({
    hostId: identity.hostId,
    routeId: identity.routeId,
    protocolVersion: identity.protocolVersion,
    adapter: {
      id: identity.adapterId,
      protocolVersion: identity.protocolVersion,
      capabilities: ['workflow.inspect'],
      handshake: async () => identity,
    },
    businessActions: [{
      id: 'inspect-workflow',
      label: 'Inspect workflow',
      requiredCapability: 'workflow.inspect',
      handler: context => invokedContexts.push(context),
    }],
  });
  if (registered.ok !== true) {
    throw new Error(`Installed host registration failed: ${registered.diagnostic.code}`);
  }

  const activated = await api.hostRegistrations.activate(identity);
  if (activated.ok !== true || activated.lease.isActive() !== true) {
    throw new Error(`Installed host activation failed: ${activated.diagnostic?.code ?? 'inactive lease'}`);
  }
  const [action] = activated.lease.getBusinessActions();
  if (!action || action.id !== 'inspect-workflow') {
    throw new Error('The installed host lease did not expose its declared business action.');
  }

  const context = { sourceStep: { id: 'installed-smoke-step' }, workflowPath: ['/workflow/editor'] };
  await action.invoke(context);
  if (invokedContexts.length !== 1 || invokedContexts[0] !== context) {
    throw new Error('The installed business action did not receive the exact renderer context.');
  }

  registered.registration.dispose();
  if (activated.lease.isActive() || activated.lease.getBusinessActions().length !== 0) {
    throw new Error('Disposing the installed registration did not revoke its active lease.');
  }
  let staleActionRejected = false;
  try {
    await action.invoke(context);
  } catch {
    staleActionRejected = true;
  }
  if (!staleActionRejected) throw new Error('A revoked installed business action remained callable.');

  console.log(`VSCODE_HOST_REGISTRATION_SMOKE_OK ${JSON.stringify({
    vscodeVersion: vscode.version,
    extensionId: extension.id,
    extensionVersion: extension.packageJSON.version,
    discovered: true,
    activated: true,
    invokedWithExactContext: true,
    revoked: true,
  })}`);
}

module.exports = { run };

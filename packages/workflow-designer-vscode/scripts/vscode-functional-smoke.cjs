const vscode = require('vscode');

const expectedCommands = [
  'beehexa.workflowDesigner.startPlayground',
  'beehexa.workflowDesigner.stopPlayground',
  'beehexa.workflowDesigner.openPlayground',
  'beehexa.workflowDesigner.validateProfile',
  'beehexa.workflowDesigner.importProfile',
  'beehexa.workflowDesigner.exportProfile',
  'beehexa.workflowDesigner.reloadProfile',
  'beehexa.workflowDesigner.openProfileFolder',
  'beehexa.workflowDesigner.installIntellisensePack',
  'beehexa.workflowDesigner.registerMcp',
  'beehexa.workflowDesigner.runMcpDoctor',
  'beehexa.workflowDesigner.openGuidelines',
  'beehexa.workflowDesigner.showStatus',
];

async function run() {
  const extension = vscode.extensions.getExtension('beehexa-corp.workflow-designer-vscode');
  if (!extension) throw new Error('Packaged Workflow Designer extension is not installed in the smoke host.');
  const api = await extension.activate();
  if (api.versionStatus?.status !== 'compatible') {
    throw new Error(`The packaged release cohort is not compatible: ${JSON.stringify(api.versionStatus)}`);
  }
  const registered = await vscode.commands.getCommands(true);
  const missing = expectedCommands.filter(command => !registered.includes(command));
  if (missing.length) throw new Error(`Missing registered commands: ${missing.join(', ')}`);
  const expectedCapabilities = {
    'beehexa.workflowDesigner.canRunProcesses': true,
    'beehexa.workflowDesigner.canUseWorkspaceFs': true,
    'beehexa.workflowDesigner.playgroundRunning': false,
  };
  if (!api.capabilities || typeof api.capabilities !== 'object'
    || Object.keys(api.capabilities).sort().join('\0') !== Object.keys(expectedCapabilities).sort().join('\0')
    || Object.entries(expectedCapabilities).some(([key, value]) => api.capabilities[key] !== value)) {
    throw new Error(`Unexpected local desktop capabilities: ${JSON.stringify(api.capabilities)}`);
  }

  const started = await vscode.commands.executeCommand('beehexa.workflowDesigner.startPlayground');
  if (started?.ok !== true || started.kind !== 'ready' || !(started.port > 0)) {
    throw new Error(`Playground did not start: ${JSON.stringify(started)}`);
  }
  const opened = await vscode.commands.executeCommand('beehexa.workflowDesigner.openPlayground');
  if (opened?.ok !== true || opened.kind !== 'opened') throw new Error(`Playground did not open: ${JSON.stringify(opened)}`);
  const stopped = await vscode.commands.executeCommand('beehexa.workflowDesigner.stopPlayground');
  if (stopped?.ok !== true || stopped.kind !== 'stopped') throw new Error(`Playground did not stop: ${JSON.stringify(stopped)}`);

  console.log(JSON.stringify({
    marker: 'VSCODE_FUNCTIONAL_SMOKE_OK',
    vscodeVersion: vscode.version,
    extensionVersion: extension.packageJSON.version,
    registeredCommands: expectedCommands.length,
    capabilityKeys: Object.keys(api.capabilities).sort(),
  }));
}

module.exports = { run };

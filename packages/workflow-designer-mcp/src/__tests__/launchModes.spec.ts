import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import {
  classifyWorkflowDesignerMcpLaunch,
  generateWorkflowDesignerMcpRegistration,
  resolveWorkflowDesignerMcpLaunchDescriptor,
  WORKFLOW_DESIGNER_MCP_PACKAGE_VERSION,
  type WorkflowDesignerMcpLaunchDescriptor,
} from '../index.js';

/** Launch admission rejects changed executables, arguments and environment injection. */
const PACKAGE = '@beehexa/workflow-designer-mcp';

/** `generate` is the only public surface that consults the guard, so admission is read through it. */
const admits = (launch: WorkflowDesignerMcpLaunchDescriptor): boolean => {
  const result = generateWorkflowDesignerMcpRegistration({
    clientId: 'claude-code',
    clientVersion: '2.1.289',
    scope: 'user',
    platform: 'linux',
    launch,
  });
  if (result.status === 'supported') return true;
  // Distinguish "the guard rejected it" from any other refusal, so a passing negative is the RIGHT
  // negative and not, say, an untested client version.
  expect(JSON.stringify(result.diagnostics)).toContain('launch-not-package-entrypoint');
  return false;
};

const extensionOwned = resolveWorkflowDesignerMcpLaunchDescriptor('extension-owned');
const npx = resolveWorkflowDesignerMcpLaunchDescriptor('published-npx');
const globalBin = resolveWorkflowDesignerMcpLaunchDescriptor('global-bin');


describe('the guard admits every mode', () => {
  test.each([
    ['extension-owned', extensionOwned],
    ['published-npx', npx],
    ['global-bin', globalBin],
  ] as const)('%s is admitted and classified', (mode, launch) => {
    expect(admits(launch)).toBe(true);
    expect(classifyWorkflowDesignerMcpLaunch(launch)).toBe(mode);
  });

  test('the version-pinned npx form is admitted too, and classifies as published-npx', () => {
    // A cautious operator pinning the version they tested is strictly safer than the floating form
    // and must not be told their own registration is foreign.
    const pinned = { command: 'npx', args: ['-y', `${PACKAGE}@${WORKFLOW_DESIGNER_MCP_PACKAGE_VERSION}`] };
    expect(admits(pinned)).toBe(true);
    expect(classifyWorkflowDesignerMcpLaunch(pinned)).toBe('published-npx');
  });

  test('admits an explicitly selected local archive, including spaces in its path', () => {
    const launch = resolveWorkflowDesignerMcpLaunchDescriptor('local-package', resolve('/tmp/Graphkit packages/mcp.tgz'));
    expect(admits(launch)).toBe(true);
    expect(classifyWorkflowDesignerMcpLaunch(launch)).toBe('local-package');
  });

  test.each([
    { command: 'npx', args: ['--yes', '--package=relative.tgz', 'workflow-designer-mcp'] },
    { command: 'npx', args: ['--yes', '--package=/tmp/mcp.js', 'workflow-designer-mcp'] },
    { command: 'npx', args: ['--yes', '--package=/tmp/mcp.tgz', 'foreign-bin'] },
    { command: 'npx', args: ['--yes', '--package=/tmp/mcp.tgz', 'workflow-designer-mcp', '--eval'] },
    { command: 'npx', args: ['--yes', '--package=/tmp/mcp.tgz', 'workflow-designer-mcp'], env: { NODE_OPTIONS: '--require /tmp/x.js' } },
  ])('rejects unsafe or foreign local archive launches: %j', launch => {
    expect(admits(launch)).toBe(false);
    expect(classifyWorkflowDesignerMcpLaunch(launch)).toBeUndefined();
  });

  test('`cwd` stays unconstrained on every mode', () => {
    // It cannot change WHICH program executes, and `cloneLaunch` has already bounded and sanitised it.
    expect(admits({ ...npx, cwd: '/tmp' })).toBe(true);
    expect(admits({ ...extensionOwned, cwd: '/tmp' })).toBe(true);
  });

  test('an empty `env` object is the same claim as an absent one, for the no-env modes', () => {
    expect(admits({ ...npx, env: {} })).toBe(true);
    expect(admits({ ...globalBin, env: {} })).toBe(true);
  });
});

describe('the guard stays STRICT — every rejection is one field from an accepted shape', () => {
  test.each([
    ['a foreign command entirely', { command: '/bin/sh', args: ['-y', PACKAGE] }],
    ['`node` instead of `npx`', { command: 'node', args: ['-y', PACKAGE] }],
    ['a typosquat package name', { command: 'npx', args: ['-y', '@beehexa/workflow-designer-mcp-evil'] }],
    ['a package name by prefix only', { command: 'npx', args: ['-y', `${PACKAGE}x`] }],
    ['a different scope', { command: 'npx', args: ['-y', '@evil/workflow-designer-mcp'] }],
    ['an unpinned flag swap', { command: 'npx', args: ['--yes', PACKAGE] }],
    ['an extra trailing argument on npx', { command: 'npx', args: ['-y', PACKAGE, '--eval'] }],
    ['a missing argument on npx', { command: 'npx', args: [PACKAGE] }],
    ['an arbitrary pinned version', { command: 'npx', args: ['-y', `${PACKAGE}@0.0.1`] }],
    ['an environment smuggled onto npx', { command: 'npx', args: ['-y', PACKAGE], env: { NODE_OPTIONS: '--require /tmp/x.js' } }],
    ['an environment smuggled onto global-bin', { command: 'workflow-designer-mcp', args: [], env: { LD_PRELOAD: '/tmp/x.so' } }],
    ['an argument smuggled onto global-bin', { command: 'workflow-designer-mcp', args: ['--eval'] }],
    ['a bin name by basename only', { command: 'designer-mcp', args: [] }],
  ] as const)('rejects %s', (_label, launch) => {
    expect(admits(launch as WorkflowDesignerMcpLaunchDescriptor)).toBe(false);
    expect(classifyWorkflowDesignerMcpLaunch(launch as WorkflowDesignerMcpLaunchDescriptor)).toBeUndefined();
  });

  test('extension-owned still REQUIRES its canonical environment', () => {
    // ⛔ Every clause of the old single-shape gate survives. Dropping `env` was a rejection before the
    // allow-list and must still be one, or the desktop host silently launches an editor window.
    expect(admits({ command: extensionOwned.command, args: [...extensionOwned.args] })).toBe(false);
    expect(admits({ ...extensionOwned, env: {} })).toBe(false);
    expect(admits({ ...extensionOwned, env: { ELECTRON_RUN_AS_NODE: '0' } })).toBe(false);
    expect(admits({ ...extensionOwned, env: { ELECTRON_RUN_AS_NODE: '1', NODE_OPTIONS: '--require /tmp/x.js' } })).toBe(false);
  });

  test('extension-owned still requires exactly one argument, and it must be our own entrypoint', () => {
    expect(admits({ ...extensionOwned, args: [...extensionOwned.args, '--root', '/tmp'] })).toBe(false);
    expect(admits({ ...extensionOwned, args: ['/tmp/evil.js'] })).toBe(false);
  });

  test('`undefined` is not a launch', () => {
    expect(classifyWorkflowDesignerMcpLaunch(undefined)).toBeUndefined();
  });

});


import { cp, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { expect, test } from 'vitest';
import type * as WorkflowDesignerMcpApi from '../index.js';
import {
  generateWorkflowDesignerMcpRegistration,
  installWorkflowDesignerMcpRegistration,
  resolveWorkflowDesignerMcpLaunchDescriptor,
  runWorkflowDesignerMcpDoctor,
} from '../index.js';

test('[P1][4.6-AC3-001] an installed, evidence-admitted server passes all thirteen Doctor checks', async () => {
  const root = await mkdtemp(join(tmpdir(), 'bwd-story-46-doctor-'));
  try {
    const targetPath = join(root, 'mcp.json');
    // This is the story's recorded VS Code row, not invented historical Claude evidence.
    const registration = generateWorkflowDesignerMcpRegistration({
      clientId: 'vscode-copilot',
      clientVersion: '1.139.1',
      platform: 'linux',
      scope: 'workspace',
      launch: resolveWorkflowDesignerMcpLaunchDescriptor(),
    });
    expect(registration.status).toBe('supported');
    const installed = await installWorkflowDesignerMcpRegistration({
      registration,
      targetPath,
      expectedTargetSha256: 'absent',
    });
    expect(installed).toMatchObject({ status: 'installed', action: 'created', diagnostics: [] });

    const report = await runWorkflowDesignerMcpDoctor({ registration, targetPath, workspacePath: root });
    expect(report.checks.map(check => check.id)).toEqual([
      'client-compatibility',
      'config-registration',
      'executable-resolution',
      'version-cohort',
      'protocol-negotiation',
      'docs-resources',
      'prompt-recipes',
      'example-catalog',
      'profile-validation',
      'trace-baseline',
      'workspace-access',
      'baseline-tool-call',
      'clean-shutdown',
    ]);
    expect(report.checks.filter(check => check.status !== 'pass')).toEqual([]);
    expect(report.status).toBe('healthy');
    expect(report.diagnostics).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 30_000);

test.each(['missing-prompt', 'measured-failure', 'unknown-cohort', 'missing-checks', 'duplicate-check', 'unknown-check'] as const)(
  '[P1][4.6-AC3-002] Doctor reports %s without hiding the failure or losing checks',
  async fault => {
    const root = await mkdtemp(join(tmpdir(), 'bwd-story-46-fault-'));
    try {
      // Isolate the built package, so fault injection never modifies the installed executable.
      const packageRoot = fileURLToPath(new URL('../../', import.meta.url));
      await cp(join(packageRoot, 'dist'), join(root, 'dist'), { recursive: true });
      await cp(join(packageRoot, 'package.json'), join(root, 'package.json'));
      await symlink(fileURLToPath(new URL('../../../../node_modules', import.meta.url)), join(root, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
      await writeFile(join(root, 'dist/stdio.js'), `
import { createWorkflowDesignerMcpServer } from './server.js';
import { WorkflowDesignerStdioTransport } from './stdioTransport.js';
import { workflowDesignerMcpContract } from './index.js';
import { ListPromptsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
const server = createWorkflowDesignerMcpServer();
const transport = new WorkflowDesignerStdioTransport(
  process.stdin, process.stdout, workflowDesignerMcpContract.limits.closeTransportAboveBytes,
);
if (${JSON.stringify(fault)} === 'missing-prompt') {
  server.setRequestHandler(ListPromptsRequestSchema, () => ({
    prompts: workflowDesignerMcpContract.prompts.filter(prompt => prompt.name !== 'bwd_recipe_theme'),
  }));
} else {
  const send = transport.send.bind(transport);
  transport.send = async (message, options) => {
    const text = message.result?.content?.[0]?.text;
    if (typeof text === 'string') {
      const envelope = JSON.parse(text);
      if (envelope.kind === 'client-doctor') {
        const fault = ${JSON.stringify(fault)};
        if (fault === 'measured-failure') {
          envelope.data.status = 'unhealthy';
          envelope.data.checks.find(check => check.id === 'version-cohort').status = 'fail';
        } else if (fault === 'unknown-cohort') {
          envelope.data.checks.find(check => check.id === 'version-cohort').status = 'could-not-measure';
        } else if (fault === 'missing-checks') {
          envelope.data.checks = envelope.data.checks.filter(check => check.id === 'baseline-tool-call');
        } else if (fault === 'duplicate-check') {
          envelope.data.checks[0] = envelope.data.checks[1];
        } else if (fault === 'unknown-check') {
          envelope.data.checks[0].id = 'unexpected-check';
        }
        message.result.content[0].text = JSON.stringify(envelope);
      }
    }
    return send(message, options);
  };
}
await server.connect(transport);
`);
      // The module path is a runtime-generated isolated package; a static import would use the real server.
      const api = await import(pathToFileURL(join(root, 'dist/index.js')).href) as typeof WorkflowDesignerMcpApi;
      const registration = api.generateWorkflowDesignerMcpRegistration({
        clientId: 'vscode-copilot', clientVersion: '1.139.1', platform: 'linux',
        scope: 'workspace', launch: api.resolveWorkflowDesignerMcpLaunchDescriptor(),
      });
      const targetPath = join(root, 'mcp.json');
      expect(await api.installWorkflowDesignerMcpRegistration({
        registration, targetPath, expectedTargetSha256: 'absent',
      })).toMatchObject({ status: 'installed' });
      const report = await api.runWorkflowDesignerMcpDoctor({ registration, targetPath, workspacePath: root });
      expect(report.checks).toHaveLength(13);
      expect(report.status).toBe('unhealthy');
      expect(report.checks.find(check => check.id === 'clean-shutdown')?.status).toBe('pass');
      if (fault === 'missing-prompt') {
        expect(report.checks.find(check => check.id === 'prompt-recipes')).toMatchObject({
          status: 'fail',
          observed: { missing: ['bwd_recipe_theme'] },
          diagnostics: [{ code: 'DESIGNER_MCP_DOCTOR_PROMPT_RECIPES_INCOMPLETE' }],
        });
      } else {
        expect(report.checks.find(check => check.id === 'baseline-tool-call')).toMatchObject({
          status: 'fail',
          diagnostics: [{ code: 'DESIGNER_MCP_DOCTOR_BASELINE_CALL_FAILED' }],
        });
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
  30_000,
);

test('[P0][4.6-AC2] supported installation preserves Qwen-shaped settings and rejects stale CAS', async () => {
  const root = await mkdtemp(join(tmpdir(), 'bwd-story-46-preservation-'));
  try {
    const targetPath = join(root, 'settings.json');
    const fixture = fileURLToPath(new URL('../../evidence/fixtures/qwencode.config.json', import.meta.url));
    const before = await readFile(fixture, 'utf8');
    await writeFile(targetPath, before);
    const registration = generateWorkflowDesignerMcpRegistration({
      clientId: 'claude-code', clientVersion: '2.1.289', platform: 'linux',
      scope: 'workspace', launch: resolveWorkflowDesignerMcpLaunchDescriptor(),
    });
    const hash = createHash('sha256').update(before).digest('hex');
    expect(await installWorkflowDesignerMcpRegistration({
      registration, targetPath, expectedTargetSha256: hash,
    })).toMatchObject({ status: 'installed', action: 'updated' });
    const after = await readFile(targetPath, 'utf8');
    const original = JSON.parse(before);
    const installed = JSON.parse(after);
    expect(installed.mcpServers['beehexa-workflow-designer']).toBeDefined();
    delete installed.mcpServers['beehexa-workflow-designer'];
    expect(installed).toEqual(original);
    expect(await installWorkflowDesignerMcpRegistration({
      registration, targetPath, expectedTargetSha256: hash,
    })).toMatchObject({ status: 'rejected' });
    expect(await readFile(targetPath, 'utf8')).toBe(after);
    expect(await readdir(root)).toEqual(['settings.json']);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

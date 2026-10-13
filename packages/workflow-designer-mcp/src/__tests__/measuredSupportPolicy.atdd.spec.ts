import { mkdtemp, access, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { createInSessionWorkflowDesignerMcpDoctorReport, generateWorkflowDesignerMcpRegistration, installWorkflowDesignerMcpRegistration } from '../clientRegistration.js';
import { WORKFLOW_DESIGNER_MCP_PACKAGE_VERSION } from '../packageVersion.js';

const launch = { command: 'npx', args: ['-y', '@beehexa/workflow-designer-mcp'] };
const registration = (platform: NodeJS.Platform, clientVersion: string) => generateWorkflowDesignerMcpRegistration({
  clientId: 'vscode-copilot', clientVersion, platform, scope: 'workspace', launch,
});

describe('measured-configuration support boundary', () => {
  test.each([
    ['darwin', '1.140.0'], ['win32', '1.140.0'], ['linux', '1.100.0'],
  ] as const)('[P1] offers unverified config for %s/%s without certifying or writing it', async (platform, version) => {
    const measured = registration('linux', '1.140.0');
    const unmeasured = registration(platform, version);
    expect(measured.status).toBe('supported');
    expect(unmeasured.status).toBe('manual');
    expect(unmeasured.evidenceId).toBeUndefined();
    expect(JSON.parse(unmeasured.configText!).servers['beehexa-workflow-designer']).toEqual({ type: 'stdio', ...launch });
    expect(unmeasured.diagnostics.map(item => [item.code, item.severity])).toEqual([
      ['DESIGNER_MCP_CLIENT_VERSION_UNTESTED', 'info'],
      ['DESIGNER_MCP_CLIENT_MANUAL_CONFIGURATION_REQUIRED', 'info'],
    ]);
    const directory = await mkdtemp(join(tmpdir(), 'designer-manual-'));
    try {
      const targetPath = join(directory, 'mcp.json');
      const result = await installWorkflowDesignerMcpRegistration({ registration: unmeasured, targetPath, expectedTargetSha256: 'absent' });
      expect(result.status).toBe('rejected');
      expect(result.diagnostics.map(item => item.code)).toContain('DESIGNER_MCP_CLIENT_CONFIG_INVALID');
      await expect(access(targetPath)).rejects.toMatchObject({ code: 'ENOENT' });
    } finally { await rm(directory, { recursive: true, force: true }); }
  });
  test('[P1] a negotiated compatible session is unverified, not incompatible, when its client pair is unmeasured', async () => {
    const report = await createInSessionWorkflowDesignerMcpDoctorReport({
      clientName: 'Visual Studio Code', clientVersion: '1.100.0',
      negotiatedProtocolVersion: '2024-11-05', declaredResourceUris: [],
      advertisedPackageVersion: WORKFLOW_DESIGNER_MCP_PACKAGE_VERSION, baselineCallPassed: true,
    });
    expect(report.checks.find(check => check.id === 'client-compatibility')).toMatchObject({
      status: 'could-not-measure',
      observed: { supportState: 'manual-unverified', protocolCompatible: true },
      diagnostics: [{ code: 'DESIGNER_MCP_CLIENT_VERSION_UNTESTED', severity: 'info' }],
    });
    expect(report.checks.find(check => check.id === 'protocol-negotiation')).toMatchObject({ status: 'pass' });
  });
});

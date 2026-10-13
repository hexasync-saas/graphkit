import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { generateWorkflowDesignerMcpRegistration, installWorkflowDesignerMcpRegistration, resolveWorkflowDesignerMcpLaunchDescriptor, workflowDesignerMcpClientProfiles } from '../index.js';

describe('client admission and guarded installation', () => {
  test('keeps launch, exact-pair, guarded-install, manual, and unsupported outcomes distinct', async () => {
    const launch = resolveWorkflowDesignerMcpLaunchDescriptor();
    const root = await mkdtemp(join(tmpdir(), 'bwd-client-matrix-'));
    try {
      let exactRow = 0;
      for (const profile of workflowDesignerMcpClientProfiles) {
        if (profile.support === 'supported') {
          for (const evidence of profile.evidence) {
            const registration = generateWorkflowDesignerMcpRegistration({
              clientId: profile.id,
              clientVersion: evidence.clientVersion,
              scope: 'workspace',
              platform: evidence.platform,
              launch,
            });
            expect(registration).toMatchObject({
              status: 'supported',
              evidenceId: evidence.evidenceId,
              diagnostics: [],
            });
            const targetPath = join(
              root,
              `${exactRow}.${profile.format === 'toml-mcp-servers' ? 'toml' : 'json'}`,
            );
            exactRow += 1;
            expect(await installWorkflowDesignerMcpRegistration({
              registration,
              targetPath,
              expectedTargetSha256: 'absent',
            })).toMatchObject({
              status: 'installed',
              targetPath,
              evidenceId: evidence.evidenceId,
              diagnostics: [],
            });

          }
          const evidence = profile.evidence[0]!;
          for (const [clientVersion, platform] of [
            [`${evidence.clientVersion}.unlisted`, evidence.platform],
            [evidence.clientVersion, 'darwin'],
          ] as const) {
            const unmeasured = generateWorkflowDesignerMcpRegistration({
              clientId: profile.id, clientVersion, scope: 'workspace', platform, launch,
            });
            expect(unmeasured.status, `${profile.id}@${clientVersion}@${platform}`).toBe('manual');
            expect(unmeasured).not.toHaveProperty('evidenceId');
            expect(unmeasured.diagnostics.map(item => item.code)).toEqual([
              'DESIGNER_MCP_CLIENT_VERSION_UNTESTED', 'DESIGNER_MCP_CLIENT_MANUAL_CONFIGURATION_REQUIRED',
            ]);
          }
        } else {
          const registration = generateWorkflowDesignerMcpRegistration({
            clientId: profile.id,
            clientVersion: 'unmeasured',
            scope: 'workspace',
            platform: 'linux',
            launch,
          });
          if (profile.support === 'manual') {
            expect(registration.status, profile.id).toBe('manual');
            expect(registration.configText, profile.id).toMatch(/\S/u);
            expect(registration).not.toHaveProperty('evidenceId');
            expect(registration.diagnostics.map(diagnostic => diagnostic.code))
              .toEqual(['DESIGNER_MCP_CLIENT_MANUAL_CONFIGURATION_REQUIRED']);
            const installed = await installWorkflowDesignerMcpRegistration({
              registration,
              targetPath: join(root, `${profile.id}.json`),
              expectedTargetSha256: 'absent',
            });
            expect(installed.status, profile.id).toBe('rejected');
            expect(installed.diagnostics.map(diagnostic => diagnostic.code))
              .toEqual(['DESIGNER_MCP_CLIENT_CONFIG_INVALID']);
          } else {
            expect(registration.status, profile.id).toBe('unsupported');
            expect(registration).not.toHaveProperty('configText');
            expect(registration.diagnostics.map(diagnostic => diagnostic.code))
              .toEqual(['DESIGNER_MCP_CLIENT_UNSUPPORTED']);
          }
        }

        if (profile.support !== 'unsupported') {
          const evidence = profile.evidence[0];
          const rejectedLaunch = generateWorkflowDesignerMcpRegistration({
            clientId: profile.id,
            clientVersion: evidence?.clientVersion ?? 'unmeasured',
            scope: 'workspace',
            platform: evidence?.platform ?? 'linux',
            launch: { ...launch, command: 'not-a-package-owned-entrypoint' },
          });
          expect(rejectedLaunch.status, profile.id).toBe('unsupported');
          expect(rejectedLaunch.diagnostics.map(diagnostic => diagnostic.code))
            .toEqual(['DESIGNER_MCP_CLIENT_CONFIG_INVALID']);
        }
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

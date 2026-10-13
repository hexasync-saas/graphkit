import { createHash } from 'node:crypto';
import { copyFile, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse as parseToml } from 'smol-toml';
import { afterEach, describe, expect, test } from 'vitest';
import {
  generateWorkflowDesignerMcpRegistration,
  installWorkflowDesignerMcpRegistration,
  resolveWorkflowDesignerMcpLaunchDescriptor,
  workflowDesignerMcpClientProfiles,
} from '../index.js';

type EvidenceRecord = Readonly<{
  clientId: string;
  present: boolean;
  clientVersion: string | null;
  platform: string;
  configFormat: string;
  configPath: string | null;
  fixture: string | null;
}>;

const packageRoot = resolve(fileURLToPath(new URL('../../', import.meta.url)));
const matrix = JSON.parse(
  await readFile(join(packageRoot, 'evidence/client-matrix.json'), 'utf8'),
) as Readonly<{ schemaVersion: number; probedAt: string; platform: string; records: readonly EvidenceRecord[] }>;


const roots = new Set<string>();
afterEach(async () => {
  await Promise.all([...roots].map(async root => {
    await rm(root, { recursive: true, force: true });
    roots.delete(root);
  }));
});
const temporaryRoot = async (): Promise<string> => {
  const root = await mkdtemp(join(tmpdir(), 'bwd-client-evidence-'));
  roots.add(root);
  return root;
};

const decode = (format: string, text: string): Readonly<Record<string, unknown>> =>
  (format === 'toml-mcp-servers' ? parseToml(text) : JSON.parse(text)) as Readonly<Record<string, unknown>>;

const tableName = (format: string): string =>
  format === 'json-servers' ? 'servers' : format === 'toml-mcp-servers' ? 'mcp_servers' : 'mcpServers';

const withoutIntendedEntry = (
  decoded: Readonly<Record<string, unknown>>,
  format: string,
): Readonly<Record<string, unknown>> => {
  const clone = JSON.parse(JSON.stringify(decoded)) as Record<string, unknown>;
  const table = clone[tableName(format)];
  if (table !== null && typeof table === 'object') {
    delete (table as Record<string, unknown>)['beehexa-workflow-designer'];
  }
  return clone;
};

describe('the client matrix carries real, re-derivable host evidence', () => {
  ;

  ;

  ;


  test.each(matrix.records.filter(record => record.fixture !== null)
    .map(record => record.fixture!)
    .filter((fixture, index, all) => all.indexOf(fixture) === index))(
    'installing into %s adds only the Workflow Designer entry',
    async fixture => {
      const record = matrix.records.find(candidate => candidate.fixture === fixture)!;
      const profile = workflowDesignerMcpClientProfiles
        .find(candidate => candidate.id === record.clientId)!;
      const root = await temporaryRoot();
      const target = join(root, `config.${profile.format === 'toml-mcp-servers' ? 'toml' : 'json'}`);
      await copyFile(join(packageRoot, fixture), target);
      const before = await readFile(target, 'utf8');

      const registration = generateWorkflowDesignerMcpRegistration({
        clientId: profile.id,
        clientVersion: profile.evidence[0]?.clientVersion ?? '0.0.0-unprobed',
        scope: 'workspace',
        platform: process.platform,
        launch: resolveWorkflowDesignerMcpLaunchDescriptor(),
      });
      const result = await installWorkflowDesignerMcpRegistration({
        registration,
        targetPath: target,
        expectedTargetSha256: createHash('sha256').update(before).digest('hex'),
      });

      if (profile.support !== 'supported') {
        // ⛔ A `manual` profile GENERATES but never WRITES. The fixture must be untouched.
        expect(result.status, profile.id).toBe('rejected');
        expect(await readFile(target, 'utf8')).toBe(before);
        expect(await readdir(root)).toEqual([target.split('/').pop()]);
        return;
      }

      expect(result, profile.id).toMatchObject({ status: 'installed', action: 'updated' });
      const after = await readFile(target, 'utf8');
      const decodedBefore = decode(profile.format, before);
      const decodedAfter = decode(profile.format, after);
      // Deep equality of the document minus the intended entry — not a substring sweep.
      expect(withoutIntendedEntry(decodedAfter, profile.format))
        .toEqual(withoutIntendedEntry(decodedBefore, profile.format));
      expect(Object.keys(decodedAfter).sort()).toEqual(Object.keys(decodedBefore).sort());
      const table = decodedAfter[tableName(profile.format)] as Record<string, unknown>;
      expect(table['beehexa-workflow-designer']).toBeDefined();
      expect(await readdir(root)).toEqual([target.split('/').pop()]);
    },
  );

  test.each(workflowDesignerMcpClientProfiles.filter(profile => profile.support === 'unsupported'))(
    '$id carries no evidence and generates nothing installable',
    profile => {
      expect(profile.evidence).toEqual([]);
      const generated = generateWorkflowDesignerMcpRegistration({
        clientId: profile.id,
        clientVersion: '1.0.0',
        scope: 'workspace',
        platform: process.platform,
        launch: resolveWorkflowDesignerMcpLaunchDescriptor(),
      });
      expect(generated.status).toBe('unsupported');
      expect(generated).not.toHaveProperty('configText');
      expect(generated.diagnostics.map(item => item.code))
        .toEqual(['DESIGNER_MCP_CLIENT_UNSUPPORTED']);
    },
  );
});

/**
 * ⛔ WHY THIS LIVES HERE AND NOT IN THE DOCS PACKAGE. `workflow-designer-docs` cannot see the client
 * matrix — it depends on the profile package alone — so the canonical `$.mcpClientRegistration`
 * example said `supportedClients: []` and listed all seven clients as "pending exact host smoke"
 * long after three of them had imported exact-version evidence. The claim propagated, unchecked,
 * into the published Guidelines, the MCP knowledge base and the IntelliSense descriptions at once.
 * This package depends on BOTH, so it is the only place the prose and the matrix can be compared.
 * Keeping the claim accurate is now a test failure, not a reading habit.
 */
;

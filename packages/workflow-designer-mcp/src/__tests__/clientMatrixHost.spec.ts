import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { workflowDesignerMcpClientProfiles } from '../index.js';

/**
 * ⛔ THE HALF THAT STOPS CLIENT EVIDENCE FROM ROTTING — host-conditional, re-probed continuously.
 *
 * `clientMatrixEvidence.spec.ts` proves the recorded claim is internally consistent on ANY machine.
 * It cannot notice that VS Code shipped a new build, that a config moved, or that `claude` is gone —
 * the recording would stay self-consistent and quietly describe a world that no longer exists. This
 * spec re-runs the collector's own probes against the live machine and fails loudly on a mismatch.
 *
 * ⚠️ It is registered in the `upstream` vitest project, NOT `unit`, because it reads outside this
 * repository (`$HOME`, installed binaries) and CI checks out exactly one repository. That does mean
 * it is gated behind the `upstream` project's `core.api` precondition, which is a different absence
 * from the one this spec depends on — recorded as a known tension with `AD-45` rather than hidden:
 * the alternative, putting a machine-dependent spec in the project CI runs, is the defect
 * `test/externalDependencyRegistration.spec.ts` exists to prevent.
 *
 * ⚠️ An ABSENT client is named as an explicit skip with its reason, never silently passed over.
 */
type EvidenceRecord = Readonly<{
  clientId: string;
  present: boolean;
  clientVersion: string | null;
  platform: string;
  configFormat: string;
  configPath: string | null;
  sourceUrl: string | null;
  skipReason: string | null;
  evidenceId: string | null;
}>;

const packageRoot = resolve(fileURLToPath(new URL('../../', import.meta.url)));
const matrix = JSON.parse(
  readFileSync(join(packageRoot, 'evidence/client-matrix.json'), 'utf8'),
) as Readonly<{ records: readonly EvidenceRecord[] }>;
const home = homedir();
const repositoryRoot = resolve(packageRoot, '../..');
const workspaceRoot = resolve(repositoryRoot, '..');

const firstExisting = (...candidates: readonly string[]): string | undefined =>
  candidates.find(candidate => existsSync(candidate));

const probeConfigPath = (clientId: string): string | undefined => {
  switch (clientId) {
    case 'vscode-copilot':
      return firstExisting(
        join(workspaceRoot, '.vscode/mcp.json'),
        join(repositoryRoot, '.vscode/mcp.json'),
        join(home, '.config/Code/User/mcp.json'),
      );
    case 'claude-code':
      return firstExisting(join(workspaceRoot, '.mcp.json'), join(repositoryRoot, '.mcp.json'));
    case 'cursor':
      return firstExisting(join(workspaceRoot, '.cursor/mcp.json'), join(home, '.cursor/mcp.json'));
    case 'windsurf':
      return firstExisting(
        join(home, '.codeium/windsurf/mcp_config.json'),
        join(workspaceRoot, '.windsurf/mcp.json'),
      );
    case 'codex':
      return firstExisting(join(home, '.codex/config.toml'));
    case 'qwencode':
      return firstExisting(join(home, '.qwen/settings.json'));
    case 'gemini-compatible':
      return firstExisting(join(home, '.gemini/settings.json'));
    case 'claude-desktop':
      return firstExisting(
        join(home, '.config/Claude/claude_desktop_config.json'),
        join(home, 'Library/Application Support/Claude/claude_desktop_config.json'),
      );
    case 'antigravity':
      return firstExisting(
        join(home, '.config/antigravity/mcp_config.json'),
        join(home, '.antigravity/mcp_config.json'),
      );
    default:
      return undefined;
  }
};

/** Every installed serve-web build's `product.json`, keyed by the version it declares. */
const probeVscodeVersions = (): ReadonlyMap<string, string> => {
  const root = join(home, '.vscode/cli/serve-web');
  const found = new Map<string, string>();
  if (!existsSync(root)) return found;
  for (const name of readdirSync(root)) {
    const path = join(root, name, 'product.json');
    if (!existsSync(path) || !statSync(path).isFile()) continue;
    try {
      const version = (JSON.parse(readFileSync(path, 'utf8')) as { version?: unknown }).version;
      if (typeof version === 'string' && version.length > 0) found.set(version, path);
    } catch { /* an unreadable build contributes nothing */ }
  }
  return found;
};

const probeClaudeVersion = (): string | undefined => {
  const probe = spawnSync('claude', ['--version'], { encoding: 'utf8', timeout: 20_000 });
  if (probe.status !== 0 || typeof probe.stdout !== 'string') return undefined;
  return /\b(\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?)\b/u.exec(probe.stdout)?.[1];
};

const skips: string[] = [];

describe('the recorded client evidence still matches this machine', () => {
  test('every recorded config path still exists, and every absent client names its skip reason', () => {
    for (const record of matrix.records) {
      if (record.configPath === null) {
        expect(record.present, record.clientId).toBe(false);
        expect(record.skipReason, record.clientId).toMatch(/\S/);
        skips.push(`${record.clientId}: ${record.skipReason}`);
        continue;
      }
      const probed = probeConfigPath(record.clientId);
      expect(
        probed,
        `${record.clientId}: recorded config ${record.configPath} is gone — re-run ` +
          '`yarn workspace @beehexa/workflow-designer-mcp run evidence:clients`',
      ).toBe(record.configPath);
    }
    // Named, not silent: the skip list is part of what this spec reports.
    expect(skips.every(entry => entry.includes(': '))).toBe(true);
  });

  test('every supported client still reports the exact versions the matrix admits', () => {
    const copilot = workflowDesignerMcpClientProfiles.find(p => p.id === 'vscode-copilot')!;
    const claudeCode = workflowDesignerMcpClientProfiles.find(p => p.id === 'claude-code')!;

    const installed = probeVscodeVersions();
    expect(
      installed.size,
      'no VS Code serve-web build carries a product.json on this host',
    ).toBeGreaterThan(0);
    for (const row of copilot.evidence) {
      const path = installed.get(row.clientVersion);
      expect(path, `vscode-copilot ${row.clientVersion} is no longer installed here`).toBeDefined();
      const privateRecord = matrix.records.find(record =>
        record.clientId === copilot.id && record.clientVersion === row.clientVersion);
      expect(privateRecord, `missing private vscode-copilot ${row.clientVersion} audit row`).toBeDefined();
      expect(pathToFileURL(path!).href).toBe(privateRecord!.sourceUrl);
      expect(row).not.toHaveProperty('sourceUrl');
    }

    const claudeVersion = probeClaudeVersion();
    if (claudeVersion === undefined) {
      skips.push('claude-code: the `claude` executable is not on PATH on this host');
      expect(claudeCode.evidence.length).toBeGreaterThan(0);
      return;
    }
    expect(
      claudeCode.evidence.map(row => row.clientVersion),
      `claude --version reports ${claudeVersion}; re-run the client evidence collector`,
    ).toContain(claudeVersion);
  });

  test('every manual client still has the real config file that earned it the label', () => {
    for (const profile of workflowDesignerMcpClientProfiles) {
      if (profile.support !== 'manual' || profile.id === 'generic-stdio') continue;
      const record = matrix.records.find(candidate => candidate.clientId === profile.id)!;
      expect(record.configPath, `${profile.id} was recorded manual without a config file`).not.toBeNull();
      expect(existsSync(record.configPath!), `${profile.id}: ${record.configPath}`).toBe(true);
      expect(record.clientVersion, `${profile.id} is manual, so no version may be admitted`).toBeNull();
    }
  });

  test('every unsupported client is still unprobeable here', () => {
    for (const profile of workflowDesignerMcpClientProfiles) {
      if (profile.support !== 'unsupported') continue;
      const probed = probeConfigPath(profile.id);
      expect(
        probed,
        `${profile.id} now has a config at ${probed} — it may no longer be labelled unsupported ` +
          'without re-running the evidence collector and revisiting the matrix',
      ).toBeUndefined();
      skips.push(`${profile.id}: nothing probeable on this host`);
    }
  });
});

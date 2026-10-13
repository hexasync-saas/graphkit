import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import {
  generateWorkflowDesignerMcpRegistration,
  resolveWorkflowDesignerMcpLaunchDescriptor,
  WORKFLOW_DESIGNER_MCP_BIN_NAME,
  WORKFLOW_DESIGNER_MCP_INSTALL_COMMANDS,
  WORKFLOW_DESIGNER_MCP_PACKAGE_NAME,
  workflowDesignerMcpClientProfiles,
} from '../index.js';

/**
 * ⛔ THE SPEC THAT PROVES `npx @beehexa/workflow-designer-mcp` CAN RESOLVE AN EXECUTABLE.
 *
 * This is not a style assertion. Measured against the already-published sibling
 * `@beehexa/hexasync-template-ide-mcp@2610.4.7`:
 *
 *   $ npx -y @beehexa/hexasync-template-ide-mcp@2610.4.7
 *   npm error could not determine executable to run
 *
 * The sibling publishes two bins — `hexasync-template-ide` and
 * `hexasync-template-ide-mcp-release-gate` — and npm's resolver takes neither, because neither
 * equals the package name's unscoped portion. This package had the IDENTICAL defect: segment
 * `workflow-designer-mcp`, bins `beehexa-workflow-designer-mcp` and
 * `beehexa-workflow-designer-mcp-config`. So the headline one-liner would have failed even after a
 * successful publish, and nothing in the repository could have told anyone.
 */
const packageRoot = resolve(fileURLToPath(new URL('../../', import.meta.url)));
const manifest = JSON.parse(await readFile(resolve(packageRoot, 'package.json'), 'utf8')) as Readonly<{
  name: string;
  bin?: Readonly<Record<string, string>>;
  files?: readonly string[];
  scripts?: Readonly<Record<string, string>>;
}>;

/**
 * npm's OWN resolver, transcribed verbatim rather than paraphrased.
 *
 * Source: `libnpmexec/lib/get-bin-from-manifest.js`, npm 10.x as shipped with Node 22.23.1 at
 * `…/lib/node_modules/npm/node_modules/libnpmexec/lib/get-bin-from-manifest.js`. Reproduced here —
 * comments and order included — because the whole value of this spec is that it is npm's decision and
 * not our opinion of it. `npxBinResolutionMatchesNpm` below asserts the transcription still
 * discriminates, by feeding it a manifest npm is KNOWN to reject.
 */
const getBinFromManifest = (mani: { name: string; bin?: Record<string, string> }): string => {
  // if we have a bin matching (unscoped portion of) packagename, use that
  // otherwise if there's 1 bin or all bin value is the same (alias), use
  // that, otherwise fail
  const bin = mani.bin ?? {};
  if (new Set(Object.values(bin)).size === 1) {
    return Object.keys(bin)[0]!;
  }
  const name = mani.name.replace(/^@[^/]+\//u, '');
  if (bin[name] !== undefined) {
    return name;
  }
  throw new Error('could not determine executable to run');
};

describe('bare `npx <package>` resolves an executable', () => {
  test('npm resolves a bin for this manifest, and it is the stdio server', () => {
    // Given this package's REAL published manifest
    // When npm's own resolver is asked which bin a bare `npx @beehexa/workflow-designer-mcp` runs
    const chosen = getBinFromManifest(manifest);
    // Then it answers, rather than throwing `could not determine executable to run`
    expect(chosen).toBe(WORKFLOW_DESIGNER_MCP_BIN_NAME);
    // And the thing it chose is the MCP stdio entrypoint, not the config CLI
    expect(manifest.bin?.[chosen]).toBe('./dist/stdio.js');
  });

  test('the resolving bin name equals the package name unscoped segment', () => {
    // ⛔ This is the ONE invariant the whole install path rests on. A rename of either side that does
    // not rename the other silently restores the sibling's failure.
    expect(WORKFLOW_DESIGNER_MCP_BIN_NAME).toBe(manifest.name.replace(/^@[^/]+\//u, ''));
    expect(WORKFLOW_DESIGNER_MCP_PACKAGE_NAME).toBe(manifest.name);
  });

  test('the transcribed resolver still rejects the manifest npm is known to reject', () => {
    // Given the published sibling's manifest, which npx measurably fails on
    const sibling = {
      name: '@beehexa/hexasync-template-ide-mcp',
      bin: {
        'hexasync-template-ide': './dist/mcp/server.js',
        'hexasync-template-ide-mcp-release-gate': './dist/server.node.js',
      },
    };
    // When the same resolver is applied
    // Then it throws exactly as npm did, so a passing test above cannot be vacuous
    expect(() => getBinFromManifest(sibling)).toThrow('could not determine executable to run');
  });

  test('the legacy bin names are retained, so no existing descriptor breaks', () => {
    // ⚠️ Adding the resolving bin must be ADDITIVE. `dist/mcp/package.json` staging, hand-written
    // configs and the sibling README pattern all name the long form.
    expect(Object.keys(manifest.bin ?? {}).sort()).toEqual([
      'beehexa-workflow-designer-mcp',
      'beehexa-workflow-designer-mcp-config',
      'workflow-designer-mcp',
    ]);
  });

  test('every bin target is inside the published `files` globs', () => {
    // A bin naming a path `files` excludes installs a dangling symlink — the tarball packs and the
    // install succeeds, and the command is broken.
    for (const target of Object.values(manifest.bin ?? {})) {
      expect(target.startsWith('./dist/')).toBe(true);
      expect(target.endsWith('.js')).toBe(true);
    }
    expect(manifest.files).toContain('dist/**/*.js');
  });
});

describe('the one-command installs produce exactly the documented bytes', () => {
  const npxLaunch = resolveWorkflowDesignerMcpLaunchDescriptor('published-npx');

  test('the published install commands are exactly these strings', () => {
    // Measured CLIs on the host these were authored against: `claude` 2.1.289, `codex-cli` 0.160.0.
    expect(WORKFLOW_DESIGNER_MCP_INSTALL_COMMANDS).toEqual({
      claudeCode:
        'claude mcp add beehexa-workflow-designer --scope user -- npx -y @beehexa/workflow-designer-mcp',
      codex: 'codex mcp add beehexa-workflow-designer -- npx -y @beehexa/workflow-designer-mcp',
      npx: 'npx @beehexa/workflow-designer-mcp',
    });
  });

  test('`claude mcp add` writes the JSON this package generates', () => {
    // Given the npx launch mode and Claude Code at the version this host probed
    const registration = generateWorkflowDesignerMcpRegistration({
      clientId: 'claude-code',
      clientVersion: '2.1.289',
      scope: 'user',
      platform: 'linux',
      launch: npxLaunch,
    });
    // When the registration is generated
    // Then it is admitted, and the config text is byte-identical to what `claude mcp add` writes
    expect(registration.status).toBe('supported');
    expect(registration.configText).toBe(`${JSON.stringify({
      mcpServers: {
        'beehexa-workflow-designer': { command: 'npx', args: ['-y', '@beehexa/workflow-designer-mcp'] },
      },
    }, null, 2)}\n`);
    // And ⛔ NO `env`: `ELECTRON_RUN_AS_NODE` is meaningless to an `npx` shebang and writing it into a
    // third-party config file would be noise the user cannot explain.
    expect(registration.configText).not.toContain('ELECTRON_RUN_AS_NODE');
  });

  test('`codex mcp add` writes the TOML this package generates', () => {
    // Given Codex CLI at the version probed on this host
    const registration = generateWorkflowDesignerMcpRegistration({
      clientId: 'codex',
      clientVersion: '0.160.0',
      scope: 'user',
      platform: 'linux',
      launch: npxLaunch,
    });
    // When the registration is generated
    // Then the `[mcp_servers.*]` table matches `~/.codex/config.toml` exactly, with no `env` table
    expect(registration.status).toBe('supported');
    expect(registration.configText).toBe(
      '[mcp_servers.beehexa-workflow-designer]\n'
      + 'command = "npx"\n'
      + 'args = ["-y", "@beehexa/workflow-designer-mcp"]\n',
    );
    expect(registration.configText).not.toContain('[mcp_servers.beehexa-workflow-designer.env]');
  });

  test('codex is `supported` with only its exact portable evidence identity', () => {
    const codex = workflowDesignerMcpClientProfiles.find(profile => profile.id === 'codex');
    expect(codex?.support).toBe('supported');
    expect(codex?.evidence).toEqual([{
      clientVersion: '0.160.0',
      evidenceId: 'a647305151a79a3179c1daaf22034ae8ad643759e25b5b221164cfbfa1274c0a',
      platform: 'linux',
    }]);
    expect(codex?.evidence[0]).not.toHaveProperty('sourceUrl');
  });

  test('the install command strings are DERIVED from the descriptor, not written beside it', () => {
    // A README one-liner that drifts from the renderer is the failure this guards. Rebuild each
    // command from the descriptor and require equality.
    const invocation = [npxLaunch.command, ...npxLaunch.args].join(' ');
    expect(WORKFLOW_DESIGNER_MCP_INSTALL_COMMANDS.claudeCode.endsWith(`-- ${invocation}`)).toBe(true);
    expect(WORKFLOW_DESIGNER_MCP_INSTALL_COMMANDS.codex.endsWith(`-- ${invocation}`)).toBe(true);
  });
});

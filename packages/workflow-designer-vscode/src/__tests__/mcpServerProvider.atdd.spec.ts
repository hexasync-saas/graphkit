/**
 * The native MCP server definition provider, and the deconfliction it forces on `registerMcp`.
 *
 * ⛔ EVERY DEGRADATION IS EXERCISED, NOT ASSERTED. The three ways this feature can produce "no server
 * offered" — no 1.101 API, a registration that refuses, a bundle with no MCP server in it — all look
 * identical from outside (`[]`), which is exactly the shape that lets a broken provider pass for a
 * correctly degraded one. So each is driven through its own cause: `__setMcpApi(false)`,
 * `__setMcpThrows(...)`, and a `resolveLaunch` that answers `undefined`.
 *
 * ⚠️ The provider factory is imported DIRECTLY from `../mcpProvider.node.js`, never through
 * `../index.js` — the same rule `mcpGuidelines.atdd.spec.ts` states for `mcpBridge.node.ts`, and for a
 * sharper reason here: `test/webHostPurity.spec.ts` asserts that `extension.node.ts` is the module's
 * only importer, so a re-export from the package entry would put a web-scanned module in the graph.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import * as vscode from 'vscode';
import {
  WORKFLOW_DESIGNER_MCP_NATIVE_CLIENT_ID,
  WORKFLOW_DESIGNER_MCP_NATIVE_CLIENT_WARNING,
  WORKFLOW_DESIGNER_MCP_PROVIDER_ID,
  WORKFLOW_DESIGNER_MCP_SERVER_LABEL,
} from '../mcpCommandContracts.js';
import {
  registerWorkflowDesignerMcpServerProvider,
  type WorkflowDesignerMcpProviderLaunch,
} from '../mcpProvider.node.js';
import { createWorkflowDesignerMcpBridge } from '../mcpBridge.node.js';

type Row = Readonly<Record<string, unknown>>;

const packageRoot = resolve(fileURLToPath(new URL('../../', import.meta.url)));
const manifest = JSON.parse(readFileSync(resolve(packageRoot, 'package.json'), 'utf8')) as Row;

const stub = vscode as unknown as Readonly<{
  __reset(): void;
  __setMcpApi(supported: boolean): void;
  __setMcpThrows(message: string | undefined): void;
  __setWorkspaceFolders(
    folders: (string | { name: string; path?: string; uri?: string })[] | undefined,
  ): void;
  __mcpProviders: readonly Readonly<{
    id: string;
    provider: {
      onDidChangeMcpServerDefinitions?: unknown;
      provideMcpServerDefinitions: () => Promise<readonly Row[]>;
    };
  }>[];
  __emitters: Readonly<{ workspaceFolders: ((value: unknown) => unknown)[] }>;
  __ui(): Readonly<{ warnings: readonly string[] }>;
}>;

/** The version the definitions must carry — read from the manifest, never a literal. */
const EXTENSION_VERSION = manifest.version as string;

const context = () => ({ extension: { packageJSON: manifest } });

/** A descriptor shaped exactly like the canonical one, without loading the MCP package. */
const LAUNCH: WorkflowDesignerMcpProviderLaunch = Object.freeze({
  command: '/fake/node',
  args: Object.freeze(['/fake/dist/stdio.js']),
  env: Object.freeze({ ELECTRON_RUN_AS_NODE: '1' }),
});

const lines: string[] = [];
const log = { appendLine: (value: string) => void lines.push(value) };

const register = (
  resolveLaunch: () => Promise<WorkflowDesignerMcpProviderLaunch | undefined> = async () => LAUNCH,
) => registerWorkflowDesignerMcpServerProvider(context(), { resolveLaunch, log });

const definitions = async (): Promise<readonly Row[]> => {
  expect(stub.__mcpProviders).toHaveLength(1);
  return stub.__mcpProviders[0]!.provider.provideMcpServerDefinitions();
};

beforeEach(() => {
  stub.__reset();
  stub.__setMcpApi(true);
  lines.length = 0;
});

afterEach(() => {
  stub.__setMcpApi(true);
  stub.__setMcpThrows(undefined);
});

describe('the native MCP server definition provider', () => {


  test('[P0] registers under the contributed id and returns three disposables', () => {
    const disposables = register();
    expect(stub.__mcpProviders.map((entry) => entry.id)).toEqual([WORKFLOW_DESIGNER_MCP_PROVIDER_ID]);
    // The provider, the folder-change subscription, and the emitter — each disposed by the caller.
    expect(disposables).toHaveLength(3);
    for (const disposable of disposables) expect(typeof disposable.dispose).toBe('function');
    expect(() => disposables.forEach((disposable) => disposable.dispose())).not.toThrow();
    expect(lines.some((line) => line.includes('with no setup'))).toBe(true);
  });

  test('[P0] degrades to no provider, and no throw, on a host without the 1.101 API', () => {
    /**
     * ⛔ THE GUARD IS NOT DECORATIVE. `engines.vscode` is `^1.90.0` here and
     * `registerMcpServerDefinitionProvider` arrived in 1.101, so an editor without it is INSIDE the
     * declared support range rather than a hypothetical old host.
     */
    stub.__setMcpApi(false);
    expect(register()).toEqual([]);
    expect(stub.__mcpProviders).toHaveLength(0);
    expect(lines.join('\n')).toContain('no MCP server definition provider API');
    // And it names the fallback, which is the capability the deconfliction below deliberately kept.
    expect(lines.join('\n')).toContain('Register MCP Client');
  });

  ;

  test('[P0] a registration that THROWS degrades to no provider rather than darking activation', () => {
    // What a missing contribution point does in a real host.
    stub.__setMcpThrows('no such contribution point');
    expect(() => register()).not.toThrow();
    expect(register()).toEqual([]);
    expect(lines.join('\n')).toContain('no such contribution point');
    expect(lines.join('\n')).toContain('Every other command is unaffected');
  });

  test('[P0] one definition per `file://` folder, unqualified label in a single-folder window', async () => {
    stub.__setWorkspaceFolders([{ name: 'acme', path: '/ws/acme' }]);
    register();
    const offered = await definitions();

    expect(offered).toHaveLength(1);
    expect(offered[0]).toBeInstanceOf(vscode.McpStdioServerDefinition);
    expect(offered[0]!.label).toBe(WORKFLOW_DESIGNER_MCP_SERVER_LABEL);
    expect(offered[0]!.command).toBe(LAUNCH.command);
    // ⛔ THE ROOT IS APPENDED to the canonical args, never substituted for them.
    expect(offered[0]!.args).toEqual(['/fake/dist/stdio.js', '--root', '/ws/acme']);
    // ⛔ `ELECTRON_RUN_AS_NODE` RIDES ALONG, or a desktop host spawns a VS Code window.
    expect(offered[0]!.env).toEqual({ ELECTRON_RUN_AS_NODE: '1' });
    expect(offered[0]!.version).toBe(EXTENSION_VERSION);
  });

  test('[P0] a multi-root workspace gets one FOLDER-QUALIFIED definition per folder', async () => {
    stub.__setWorkspaceFolders([
      { name: 'acme', path: '/ws/acme' },
      { name: 'globex', path: '/ws/globex' },
    ]);
    register();
    const offered = await definitions();

    expect(offered.map((item) => item.label)).toEqual([
      `${WORKFLOW_DESIGNER_MCP_SERVER_LABEL} — acme`,
      `${WORKFLOW_DESIGNER_MCP_SERVER_LABEL} — globex`,
    ]);
    expect(offered.map((item) => item.args)).toEqual([
      ['/fake/dist/stdio.js', '--root', '/ws/acme'],
      ['/fake/dist/stdio.js', '--root', '/ws/globex'],
    ]);
  });

  test('[P0] a non-`file://` folder is DECLINED by name, and the file folders beside it are still offered', async () => {
    /**
     * A `vscode-vfs://` folder has no path a child process could ever open. Handing one to `--root`
     * would produce a server that looks healthy and answers "not found" for every profile in it.
     */
    stub.__setWorkspaceFolders([
      { name: 'acme', path: '/ws/acme' },
      { name: 'remote-repo', uri: 'vscode-vfs://github/beehexa/templates' },
    ]);
    register();
    const offered = await definitions();

    // ⛔ ONE definition, and therefore the UNQUALIFIED label: the count that decides qualification is
    // the LOCAL count, not the folder count.
    expect(offered).toHaveLength(1);
    expect(offered[0]!.label).toBe(WORKFLOW_DESIGNER_MCP_SERVER_LABEL);
    expect(lines.join('\n')).toContain('remote-repo is a vscode-vfs:// folder');
  });

  test('[P0] a window with only non-`file://` folders, and a window with none, offer nothing', async () => {
    stub.__setWorkspaceFolders([{ name: 'remote-repo', uri: 'vscode-vfs://github/beehexa/x' }]);
    register();
    expect(await definitions()).toEqual([]);

    stub.__setWorkspaceFolders(undefined);
    expect(await definitions()).toEqual([]);
  });

  test('[P0] a bundle with no MCP server offers nothing, and says which fix applies', async () => {
    stub.__setWorkspaceFolders([{ name: 'acme', path: '/ws/acme' }]);
    register(async () => undefined);
    expect(await definitions()).toEqual([]);
    expect(lines.join('\n')).toContain('could not be located in this host');
  });

  test('[P0] the launch descriptor is resolved ONCE per call, not once per folder', async () => {
    let calls = 0;
    stub.__setWorkspaceFolders([
      { name: 'a', path: '/ws/a' },
      { name: 'b', path: '/ws/b' },
      { name: 'c', path: '/ws/c' },
    ]);
    register(async () => {
      calls += 1;
      return LAUNCH;
    });
    expect(await definitions()).toHaveLength(3);
    expect(calls).toBe(1);
  });

  test('[P0] a workspace folder added or removed RE-FIRES `onDidChangeMcpServerDefinitions`', async () => {
    /**
     * ⛔ THE EDITOR ONLY ASKS AGAIN WHEN TOLD. Without this the server list is whatever the window
     * held at activation, and a folder opened afterwards gets no server for the life of the window.
     */
    stub.__setWorkspaceFolders([{ name: 'acme', path: '/ws/acme' }]);
    register();

    let fired = 0;
    const onDidChange = stub.__mcpProviders[0]!.provider
      .onDidChangeMcpServerDefinitions as (listener: () => void) => { dispose(): void };
    expect(typeof onDidChange).toBe('function');
    onDidChange(() => {
      fired += 1;
    });

    stub.__setWorkspaceFolders([
      { name: 'acme', path: '/ws/acme' },
      { name: 'globex', path: '/ws/globex' },
    ]);
    for (const handler of stub.__emitters.workspaceFolders) {
      handler({ added: [{ name: 'globex' }], removed: [] });
    }

    expect(fired).toBe(1);
    // And the next answer reflects the change, which is what the event was for.
    expect(await definitions()).toHaveLength(2);
  });
});

describe('the `registerMcp` / native-provider deconfliction', () => {
  /**
   * ⛔ THE CLAIM IS VERIFIED AGAINST THE MATRIX, not taken on trust: `vscode-copilot` is a `supported`
   * client whose configuration target is VS Code's own `mcp.json`, so configuring it adds a second
   * row for the server `contributes.mcpServerDefinitionProviders` already offers.
   *
   * ⚠️ AN ANNOTATION, NOT A REFUSAL. `ok`, `registration` and `diagnostics` are untouched — and
   * `mcpGuidelines.atdd.spec.ts` proves that independently, field-for-field against the canonical
   * generator over EVERY shipped client id, including this one.
   */
  test('[P0] `vscode-copilot` is still generated, and is annotated and warned about as a duplicate', async () => {
    const bridge = createWorkflowDesignerMcpBridge();
    const result = await bridge.registerMcp({
      clientId: WORKFLOW_DESIGNER_MCP_NATIVE_CLIENT_ID,
      clientVersion: '1.137.0',
    });

    // The capability is intact: the canonical registration happened, and `ok` is still the canonical
    // rule for it rather than anything this deconfliction decided.
    expect(result.ok).toBe(result.registration!.status !== 'unsupported');
    expect(result.registration?.clientId).toBe(WORKFLOW_DESIGNER_MCP_NATIVE_CLIENT_ID);
    // ⚠️ Asserted only where the matrix row is actually supported — the evidence above is
    // `platform: 'linux'`, and a matrix lookup on another platform is a different (honest) answer.
    if (result.registration!.status === 'supported') {
      expect(typeof result.registration?.configText).toBe('string');
    }
    // And the caller is TOLD, twice: on the result and in the editor.
    expect(result.nativeProviderDuplicate).toBe(true);
    expect(stub.__ui().warnings).toContain(WORKFLOW_DESIGNER_MCP_NATIVE_CLIENT_WARNING);
    // ⛔ NO DIAGNOSTIC IS APPENDED. The four extension-local codes are a closed list and this is not
    // a refusal, so the canonical diagnostics are exactly what the generator returned.
    expect(result.diagnostics).toBe(result.registration!.diagnostics);
  });

  test('[P0] every OTHER client is untouched — no annotation, no warning', async () => {
    const bridge = createWorkflowDesignerMcpBridge();
    for (const clientId of ['cursor', 'claude-code', 'generic-stdio', 'gemini-compatible']) {
      const result = await bridge.registerMcp({ clientId, clientVersion: '1.0.0' });
      expect(result.nativeProviderDuplicate, clientId).toBeUndefined();
    }
    expect(stub.__ui().warnings).not.toContain(WORKFLOW_DESIGNER_MCP_NATIVE_CLIENT_WARNING);
  });

  ;
});

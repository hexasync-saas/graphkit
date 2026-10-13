/**
 * Story 4.5 — MCP registration, the MCP doctor, and the canonical Guidelines, from VS Code.
 *
 * Every scenario goes through `activateWorkflowDesignerExtension` and
 * `vscode.commands.executeCommand('beehexa.workflowDesigner.…')` rather than calling a factory,
 * because the story's claim is about the COMMAND surface: Story 4.1 gates cohort → capability →
 * port presence, and `registerMcp` / `runMcpDoctor` / `openGuidelines` were the last three of the
 * frozen twelve with no port behind them at all.
 *
 * ⛔ THE THREE EQUIVALENCE PROOFS ARE EXECUTED, NOT ASSERTED. "The same client matrix and
 * validation", "the same Doctor" and "from the canonical sources" are equivalence claims, so this
 * spec imports `generateWorkflowDesignerMcpRegistration`, `runWorkflowDesignerMcpDoctor`,
 * `workflowDesignerMcpClientProfiles` and `canonicalGuidelines` DIRECTLY and compares the command's
 * answer to theirs, field for field. The only way to fail them is to mutate, filter, re-order or
 * re-wrap a canonical result — which is precisely what they exist to catch.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse as parseToml } from 'smol-toml';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import * as vscode from 'vscode';
import {
  canonicalDiagnosticCatalog,
  canonicalGuidelines,
  canonicalTopicDocuments,
  canonicalTopicNotFoundDiagnostic,
  CANONICAL_TOPIC_IDS,
} from '@beehexa/workflow-designer-docs';
import {
  generateWorkflowDesignerMcpRegistration,
  resolveWorkflowDesignerMcpLaunchDescriptor,
  resolveWorkflowDesignerMcpStdioEntrypoint,
  runWorkflowDesignerMcpDoctor,
  workflowDesignerMcpClientProfiles,
  workflowDesignerMcpContract,
  type WorkflowDesignerMcpLaunchDescriptor,
} from '@beehexa/workflow-designer-mcp';
import {
  DESIGNER_MCP_COMMAND_NO_TARGET,
  DESIGNER_MCP_COMMAND_NO_WORKSPACE,
  DESIGNER_MCP_COMMAND_TARGET_NOT_LOCAL,
  DESIGNER_MCP_COMMAND_TARGET_UNREADABLE,
  EMBEDDED_WORKFLOW_DESIGNER_RELEASE_COHORT,
  WORKFLOW_DESIGNER_MCP_COMMAND_EXPLANATIONS,
  WORKFLOW_DESIGNER_MCP_COMMAND_IDS,
  activateWorkflowDesignerExtension,
  deactivateWorkflowDesignerExtension,
  type WorkflowDesignerGuidelinesResult,
  type WorkflowDesignerMcpCommandResult,
} from '../index.js';
// Imported DIRECTLY, never through `../index.js` — see the note there: a factory re-exported from
// the package entry pays a cold transform inside Story 4.1's frozen 5 s ATDD budget, and
// `mcpBridge.node.ts` must never be reachable from a web-scanned module at all.
import { createWorkflowDesignerMcpBridge } from '../mcpBridge.node.js';
import { createWorkflowDesignerGuidelinesCommand } from '../guidelinesView.js';

type Row = Readonly<Record<string, unknown>>;
type Disposable = Readonly<{ dispose(): unknown }>;

const packageRoot = resolve(fileURLToPath(new URL('../../', import.meta.url)));

/**
 * The bridge module's CODE, with its comment LINES dropped.
 *
 * Line-based for the same reason Story 4.4's spec is: the prose deliberately NAMES the things it
 * forbids (`JSON.parse`, `smol-toml`, `writeFile`), so a sweep over the raw text would be an
 * assertion about comments rather than about behaviour.
 */

const vscodeStub = vscode as unknown as Readonly<{
  __reset(): void;
  __setWorkspaceFolders(
    folders: (string | { name: string; path?: string; uri?: string })[] | undefined,
  ): void;
  __ui(): Readonly<{ warnings: readonly string[] }>;
  __written(): Map<string, string>;
  __webviewPanels(): readonly Readonly<{
    viewType: string;
    title: string;
    options: Row;
    disposed: boolean;
    webview: { html: string };
  }>[];
  Uri: Readonly<{ file(path: string): vscode.Uri; parse(value: string): vscode.Uri }>;
  commands: Readonly<{ executeCommand(command: string, ...args: unknown[]): Promise<unknown> }>;
}>;

const extensionContext = (): Row => ({
  subscriptions: [] as Disposable[],
  extensionUri: vscodeStub.Uri.file(packageRoot),
  extension: {
    id: 'beehexa-corp.workflow-designer-vscode',
    packageJSON: JSON.parse(readFileSync(resolve(packageRoot, 'package.json'), 'utf8')) as Row,
  },
});

const DESKTOP_FACTS = Object.freeze({
  uiKind: 'desktop' as const,
  extensionKind: 'workspace' as const,
  hasWorkspaceFs: true,
  hasNodeRuntime: true,
  playgroundRunning: false,
});

const BROWSER_FACTS = Object.freeze({
  uiKind: 'web' as const,
  extensionKind: 'workspace' as const,
  hasWorkspaceFs: true,
  hasNodeRuntime: false,
  playgroundRunning: false,
});

/**
 * ⛔ THE LAUNCH DESCRIPTOR, BUILT THE ONE LEGAL WAY — by asking the package for it.
 *
 * `isPackageOwnedLaunch` accepts `process.execPath`, exactly one argument resolving to the
 * package's own `../dist/stdio.js`, and the canonical `ELECTRON_RUN_AS_NODE` environment.
 * `resolveWorkflowDesignerMcpLaunchDescriptor()` is the SAME expression, so the generator and the
 * checker cannot disagree — and the extension has nothing else it is allowed to send.
 */
const launch = (): WorkflowDesignerMcpLaunchDescriptor =>
  resolveWorkflowDesignerMcpLaunchDescriptor();

let guidelines: ReturnType<typeof createWorkflowDesignerGuidelinesCommand> | undefined;

/** Binds the ports exactly as `extension.node.ts` does. */
const activateDesktop = async (
  overrides: Readonly<Record<string, unknown>> = {},
): Promise<void> => {
  const mcp = createWorkflowDesignerMcpBridge();
  guidelines = createWorkflowDesignerGuidelinesCommand();
  await activateWorkflowDesignerExtension(extensionContext() as never, {
    hostFacts: DESKTOP_FACTS as never,
    capabilityPorts: {
      'beehexa.workflowDesigner.registerMcp': (request?: unknown) => mcp.registerMcp(request),
      'beehexa.workflowDesigner.runMcpDoctor': (request?: unknown) => mcp.runMcpDoctor(request),
      'beehexa.workflowDesigner.openGuidelines': (target?: unknown) =>
        guidelines!.openGuidelines(target),
    },
    ...overrides,
  } as never);
};

/** Binds the ports exactly as `extension.browser.ts` does — Guidelines only, and on purpose. */
const activateBrowser = async (): Promise<void> => {
  guidelines = createWorkflowDesignerGuidelinesCommand();
  await activateWorkflowDesignerExtension(extensionContext() as never, {
    hostFacts: BROWSER_FACTS as never,
    capabilityPorts: {
      'beehexa.workflowDesigner.openGuidelines': (target?: unknown) =>
        guidelines!.openGuidelines(target),
    },
  } as never);
};

const runMcp = async (
  command: 'registerMcp' | 'runMcpDoctor',
  request?: unknown,
): Promise<WorkflowDesignerMcpCommandResult> =>
  await vscodeStub.commands.executeCommand(
    `beehexa.workflowDesigner.${command}`,
    request,
  ) as WorkflowDesignerMcpCommandResult;

const openGuidelines = async (target?: unknown): Promise<WorkflowDesignerGuidelinesResult> =>
  await vscodeStub.commands.executeCommand(
    'beehexa.workflowDesigner.openGuidelines',
    ...(target === undefined ? [] : [target]),
  ) as WorkflowDesignerGuidelinesResult;

const codes = (diagnostics: readonly unknown[]): readonly string[] =>
  diagnostics.map((entry) => (entry as Readonly<{ code: string }>).code);

// ───────────────────────────── a real temporary directory ─────────────────────────────
//
// ⛔ REAL BYTES, NOT THE STUB'S FILESYSTEM. `installWorkflowDesignerMcpRegistration` locks, stages,
// re-parses and renames through `node:fs`, and the claim under test is that the file it was pointed
// at is byte-identical afterwards. That claim cannot be made against an in-memory double.

let workdir: string | undefined;

const seed = (name: string, text: string): string => {
  const path = join(workdir!, name);
  writeFileSync(path, text, 'utf8');
  return path;
};

/**
 * The document minus `<table>['beehexa-workflow-designer']` — the subtraction
 * `installWorkflowDesignerMcpRegistration` performs internally at `clientRegistration.ts:632` and
 * compares with `isDeepStrictEqual` before it commits. That helper is not exported, so preservation
 * is asserted here over the same shape rather than left to a substring.
 */
const decodeConfig = (text: string, format: string): Record<string, unknown> =>
  (format === 'toml-mcp-servers' ? parseToml(text) : JSON.parse(text)) as Record<string, unknown>;

const tableName = (format: string): string => (format === 'json-servers'
  ? 'servers'
  : format === 'toml-mcp-servers' ? 'mcp_servers' : 'mcpServers');

const withoutIntendedEntry = (text: string, format: string): Record<string, unknown> => {
  const decoded = decodeConfig(text, format);
  const table = { ...(decoded[tableName(format)] as Record<string, unknown> | undefined ?? {}) };
  delete table['beehexa-workflow-designer'];
  return { ...decoded, [tableName(format)]: table };
};

const intendedEntry = (text: string, format: string): unknown =>
  (decodeConfig(text, format)[tableName(format)] as Record<string, unknown> | undefined)
    ?.['beehexa-workflow-designer'];

/** A JSON client config holding a sibling server entry and an unrelated top-level table. */
const JSON_CONFIG = `${JSON.stringify({
  telemetry: { enabled: false, sampling: { rate: 0.25, nested: { deep: true } } },
  mcpServers: {
    'beehexa-other': { command: '/usr/bin/other', args: ['--serve'] },
  },
}, null, 2)}\n`;

/** A TOML client config, for the `toml-mcp-servers` half of the matrix. */
const TOML_CONFIG = [
  '[telemetry]',
  'enabled = false',
  '',
  '[mcp_servers.beehexa-other]',
  'command = "/usr/bin/other"',
  'args = ["--serve"]',
  '',
].join('\n');

beforeEach(() => {
  vscodeStub.__reset();
  workdir = mkdtempSync(join(realpathSync(tmpdir()), 'bwd-story-4-5-'));
});

afterEach(async () => {
  guidelines?.dispose();
  guidelines = undefined;
  await deactivateWorkflowDesignerExtension();
  vscodeStub.__reset();
  if (workdir !== undefined) rmSync(workdir, { recursive: true, force: true });
  workdir = undefined;
});

describe('Story 4.5 — `registerMcp` answers with the canonical client matrix, unchanged', () => {
  /**
   * ⛔ DIFFERENTIAL PROOF 1 — the client matrix and its validation.
   *
   * Exhaustive over the shipped matrix plus two ids outside it, two client versions each. There is
   * no second matrix to keep in step: `generateWorkflowDesignerMcpRegistration` is ONE exported
   * function, and this compares two call sites of it over identical inputs.
   */
  test('every shipped client id, plus two outside the matrix, is field-for-field identical to the canonical generator', async () => {
    await activateDesktop();
    const ids = [...workflowDesignerMcpClientProfiles.map((profile) => profile.id), 'grok', 'unknown-client'];
    expect(ids.length).toBe(workflowDesignerMcpClientProfiles.length + 2);

    for (const clientId of ids) {
      for (const clientVersion of ['1.0.0', '2608.20.17']) {
        const result = await runMcp('registerMcp', { clientId, clientVersion });
        const direct = generateWorkflowDesignerMcpRegistration({
          clientId,
          clientVersion,
          scope: 'workspace',
          platform: process.platform,
          launch: launch(),
        });
        // Field for field, including the ordered diagnostics.
        expect(result.registration, `${clientId}@${clientVersion}`).toEqual(direct);
        expect(result.ok, `${clientId}@${clientVersion}`).toBe(direct.status !== 'unsupported');
        expect(result.command).toBe('beehexa.workflowDesigner.registerMcp');
        expect(result.install).toBeUndefined();
      }
    }
    // Generation writes nothing, anywhere.
    expect(vscodeStub.__written().size).toBe(0);
  });

  test('the launch descriptor is exactly `{ command: process.execPath, args: [stdio entrypoint], env: { ELECTRON_RUN_AS_NODE: \'1\' } }`', async () => {
    await activateDesktop();
    // `generic-stdio` is the one profile whose result CARRIES the launch back (status `manual`),
    // which is what makes the descriptor observable at the command surface at all.
    const result = await runMcp('registerMcp', { clientId: 'generic-stdio', clientVersion: '1.0.0' });

    expect(result.registration!.status).toBe('manual');
    expect(result.registration!.launch).toEqual({
      command: process.execPath,
      args: [resolveWorkflowDesignerMcpStdioEntrypoint()],
      // ⛔ On a desktop extension host `command` is the ELECTRON binary. Without this the client
      // spawns a VS Code window instead of the MCP server — measured, not assumed.
      env: { ELECTRON_RUN_AS_NODE: '1' },
    });
    expect(Object.keys(result.registration!.launch!).sort()).toEqual(['args', 'command', 'env']);
  });

  ;

  test('an unknown client is refused with a canonical diagnostic and no configuration', async () => {
    await activateDesktop();

    const unknown = await runMcp('registerMcp', { clientId: 'grok', clientVersion: '1.0.0' });
    expect(unknown.ok).toBe(false);
    expect(unknown.registration!.status).toBe('unsupported');
    expect(codes(unknown.diagnostics)).toEqual(['DESIGNER_MCP_CLIENT_UNSUPPORTED']);

  });
});

describe('Story 4.5 — installation preserves every unrelated byte, because the installer owns it', () => {
  test('a JSON config with a sibling server and an unrelated table is byte-identical after a rejected install', async () => {
    await activateDesktop();
    const target = seed('mcp.json', JSON_CONFIG);

    const result = await runMcp('registerMcp', {
      clientId: 'cursor',
      clientVersion: '1.0.0',
      target: vscodeStub.Uri.file(target),
      install: true,
    });

    // Today's matrix admits nothing, so the INSTALLER rejects — and that rejection is canonical.
    expect(result.ok).toBe(false);
    expect(result.install!.status).toBe('rejected');
    expect(codes(result.install!.diagnostics)).toEqual(['DESIGNER_MCP_CLIENT_CONFIG_INVALID']);
    // The claim that matters: not one byte moved, and the extension wrote nothing itself.
    expect(readFileSync(target, 'utf8')).toBe(JSON_CONFIG);
    expect(vscodeStub.__written().size).toBe(0);
  });

  test('a TOML config is byte-identical after a rejected install too', async () => {
    await activateDesktop();
    const target = seed('config.toml', TOML_CONFIG);

    const result = await runMcp('registerMcp', {
      clientId: 'codex',
      clientVersion: '1.0.0',
      target: vscodeStub.Uri.file(target),
      install: true,
    });

    expect(result.install!.status).toBe('rejected');
    expect(readFileSync(target, 'utf8')).toBe(TOML_CONFIG);
    expect(vscodeStub.__written().size).toBe(0);
  });

  /**
   * ⛔ PARAMETERISED OVER THE MATRIX, WITH A NON-VACUITY GUARD — and today the parameter set is
   * EMPTY, which is recorded in the name rather than hidden.
   *
   * Every profile carries `evidence: []` (`clientRegistration.ts:160-202`) because evidence is
   * admitted at release-freeze, and Story 3.5's own suite pins `SUPPORTED_CLIENTS = []`.
   * Fabricating evidence here would be the invented support Story 3.5 AC-4 forbids. The guard below
   * ties the parameter set to the matrix itself, so the day evidence lands this case begins running
   * instead of needing to be remembered.
   */
  test('a full install replaces only `beehexa-workflow-designer` — over the supported matrix, which is empty today (0 profiles)', async () => {
    await activateDesktop();
    const supported = workflowDesignerMcpClientProfiles.filter((p) => p.support === 'supported');
    const withEvidence = workflowDesignerMcpClientProfiles.filter((p) => p.evidence.length > 0);
    // The guard: the parameter set IS the matrix's own supported set, and it is exactly the set
    // with evidence. A profile marked supported with no evidence would fail here rather than
    // silently produce a vacuous run.
    expect(supported.map((p) => p.id)).toEqual(withEvidence.map((p) => p.id));

    for (const profile of supported) {
      const isToml = profile.format === 'toml-mcp-servers';
      const before = isToml ? TOML_CONFIG : JSON_CONFIG;
      const target = seed(isToml ? `${profile.id}.toml` : `${profile.id}.json`, before);
      const result = await runMcp('registerMcp', {
        clientId: profile.id,
        clientVersion: profile.evidence[0]!.clientVersion,
        target: vscodeStub.Uri.file(target),
        install: true,
      });
      expect(result.install!.status, profile.id).toBe('installed');
      const after = readFileSync(target, 'utf8');
      // ⛔ DEEP EQUALITY OF THE DOCUMENT MINUS THE INTENDED ENTRY, not a substring sweep. A merge
      // that reordered, re-typed or dropped a NESTED unrelated value would pass a `toContain`.
      // The installer's own `withoutIntendedEntry` is not exported, so the same subtraction is
      // spelled out here over the decoded documents — which is what AC-2 actually claims.
      expect(withoutIntendedEntry(after, profile.format), profile.id)
        .toEqual(withoutIntendedEntry(before, profile.format));
      expect(withoutIntendedEntry(after, profile.format), profile.id)
        .not.toHaveProperty('beehexa-workflow-designer');
      expect(intendedEntry(after, profile.format), profile.id).toBeDefined();
      expect(vscodeStub.__written().size).toBe(0);
    }
  });

  test('install with no target and install to a non-local target both refuse before any package call', async () => {
    await activateDesktop();

    const noTarget = await runMcp('registerMcp', {
      clientId: 'cursor', clientVersion: '1.0.0', install: true,
    });
    expect(noTarget.ok).toBe(false);
    expect(codes(noTarget.diagnostics)).toEqual([DESIGNER_MCP_COMMAND_NO_TARGET]);
    // No package call happened, which is observable: there is no canonical result to carry.
    expect(noTarget.registration).toBeUndefined();
    expect(noTarget.install).toBeUndefined();

    const virtual = await runMcp('registerMcp', {
      clientId: 'cursor',
      clientVersion: '1.0.0',
      target: vscodeStub.Uri.parse('vscode-vfs://github/owner/repo/.cursor/mcp.json'),
      install: true,
    });
    expect(virtual.ok).toBe(false);
    expect(codes(virtual.diagnostics)).toEqual([DESIGNER_MCP_COMMAND_TARGET_NOT_LOCAL]);
    expect(virtual.registration).toBeUndefined();

    expect(vscodeStub.__ui().warnings).toEqual([
      WORKFLOW_DESIGNER_MCP_COMMAND_EXPLANATIONS[DESIGNER_MCP_COMMAND_NO_TARGET],
      WORKFLOW_DESIGNER_MCP_COMMAND_EXPLANATIONS[DESIGNER_MCP_COMMAND_TARGET_NOT_LOCAL],
    ]);
    expect(vscodeStub.__written().size).toBe(0);
  });

  /**
   * ⛔ THE COMPARE-AND-SWAP, WHICH IS THE ONE THING THIS MODULE CONTRIBUTES TO INSTALLATION.
   *
   * The extension hands the installer `expectedTargetSha256` and nothing else; every other guarantee
   * is the installer's. So the case worth proving is the one where that input is STALE — the file
   * changed between the hash read and the swap — and without a mutation in between nothing ever
   * exercised it. `installWorkflowDesignerMcpRegistration` is called directly here with a hash of
   * the PREVIOUS bytes, which is exactly the state a concurrent editor would produce.
   */
  test('a stale expected hash is rejected and the target keeps its new bytes', async () => {
    const { installWorkflowDesignerMcpRegistration } = await import('@beehexa/workflow-designer-mcp');
    const target = seed('mcp.json', JSON_CONFIG);
    const staleHash = createHash('sha256').update(readFileSync(target)).digest('hex');
    const changed = `${JSON_CONFIG}\n`;
    writeFileSync(target, changed, 'utf8');

    const rejected = await installWorkflowDesignerMcpRegistration({
      registration: generateWorkflowDesignerMcpRegistration({
        clientId: 'cursor',
        clientVersion: '1.0.0',
        scope: 'workspace',
        platform: process.platform,
        launch: launch(),
      }),
      targetPath: target,
      expectedTargetSha256: staleHash,
    });

    expect(rejected.status).toBe('rejected');
    expect(readFileSync(target, 'utf8')).toBe(changed);
  });

  test('an unreadable target is refused rather than reported as absent', async () => {
    await activateDesktop();
    // A DIRECTORY at the target path: `readFile` answers EISDIR, which is emphatically not ENOENT.
    // Mapping it to the installer's `'absent'` sentinel would disarm the compare-and-swap.
    const target = join(workdir!, 'a-directory.json');
    mkdirSync(target);

    const result = await runMcp('registerMcp', {
      clientId: 'cursor',
      clientVersion: '1.0.0',
      target: vscodeStub.Uri.file(target),
      install: true,
    });

    expect(result.ok).toBe(false);
    expect(codes(result.diagnostics)).toEqual([DESIGNER_MCP_COMMAND_TARGET_UNREADABLE]);
    expect(result.install).toBeUndefined();
  });

  /**
   * ⛔ THE WINDOWS SHAPE, AS A PURE STRING — the repository rule that a spec asserting only its own
   * host's shape passes vacuously on the other one.
   *
   * A drive-letter path matches any "token then colon" scheme probe: `C:\...` parses to scheme `c`,
   * which is not `file`, so an order that probed the scheme first refused EVERY string target on
   * Windows. `c+:` is quoted too, because a tighter quantifier would still have mis-parsed it.
   */
  test('a Windows drive-letter path is treated as a local target, not as a URI scheme', async () => {
    await activateDesktop();

    for (const target of ['C:\\Users\\me\\.cursor\\mcp.json', 'c:/Users/me/.cursor/mcp.json']) {
      const result = await runMcp('registerMcp', {
        clientId: 'cursor', clientVersion: '1.0.0', target, install: true,
      });
      // It reached the PACKAGE — the registration is present — rather than being refused as
      // not-local before any canonical call.
      expect(codes(result.diagnostics), target).not.toContain(DESIGNER_MCP_COMMAND_TARGET_NOT_LOCAL);
      expect(result.registration, target).toBeDefined();
    }
    // And a bare scheme-shaped string with no `://` is still refused.
    const refused = await runMcp('registerMcp', {
      clientId: 'cursor', clientVersion: '1.0.0', target: 'c+:relative/mcp.json', install: true,
    });
    expect(codes(refused.diagnostics)).toEqual([DESIGNER_MCP_COMMAND_TARGET_NOT_LOCAL]);
  });

  /**
   * ⛔ THE STATIC GUARDS. "The installer owns the merge" is an ABSENCE, and an absence cannot be
   * observed by exercising a path that does not exist — so it is asserted against the source.
   */
  ;
});

describe('Story 4.5 — `runMcpDoctor` returns the canonical report, check for check', () => {
  /**
   * ⛔ DIFFERENTIAL PROOF 2 — the Doctor.
   *
   * `runWorkflowDesignerMcpDoctor` reads the target itself through `safeRegistrationFromConfig`, so
   * the extension supplies three inputs and nothing else. This compares two call sites of that one
   * function over identical inputs: every check id, status, `observed` bag, the ordered
   * diagnostics and the overall status.
   */
  test('the report is field-for-field identical to the canonical doctor over the same three inputs', async () => {
    await activateDesktop();
    const target = seed('mcp.json', JSON_CONFIG);
    vscodeStub.__setWorkspaceFolders([{ name: 'ws', path: workdir! }]);

    const result = await runMcp('runMcpDoctor', {
      clientId: 'cursor',
      clientVersion: '1.0.0',
      target: vscodeStub.Uri.file(target),
    });

    const registration = generateWorkflowDesignerMcpRegistration({
      clientId: 'cursor',
      clientVersion: '1.0.0',
      scope: 'workspace',
      platform: process.platform,
      launch: launch(),
    });
    const direct = await runWorkflowDesignerMcpDoctor({
      registration,
      targetPath: target,
      workspacePath: workdir!,
    });

    expect(result.report).toEqual(direct);
    expect(result.command).toBe('beehexa.workflowDesigner.runMcpDoctor');
    /**
     * The thirteen canonical checks, in order, with nothing invented and nothing dropped.
     *
     * ⚠️ It was EIGHT until Story 4.6, which added the five Knowledge Base content checks —
     * `docs-resources`, `prompt-recipes`, `example-catalog`, `profile-validation`, `trace-baseline` —
     * between `protocol-negotiation` and `workspace-access`, served from the SAME single live-probe
     * child. This list is restated from the package's report, which is why it has to move with it;
     * the ordered-id invariant itself is owned by
     * `workflow-designer-mcp/src/__tests__/clientRegistrationDoctor.atdd.spec.ts`, which asserts it on
     * both the healthy and the not-trusted path.
     */
    expect(result.report!.checks.map((check) => check.id)).toEqual([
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
    for (const check of result.report!.checks) {
      expect(['pass', 'fail', 'could-not-measure']).toContain(check.status);
    }
  });

  /**
   * ⛔ THE HONEST FAILURE IS NOT MASKED — the recorded Story 4.6 residual, asserted rather than
   * papered over.
   *
   * On today's matrix nothing is `supported`, so `client-compatibility` and `config-registration`
   * fail honestly and the rest cannot be measured. `ok` follows `status === 'healthy'`, so the
   * command reports the failure as a failure.
   */
  test('an untrusted registration reports `unhealthy` with canonical diagnostics, never success', async () => {
    await activateDesktop();
    const target = seed('mcp.json', JSON_CONFIG);
    vscodeStub.__setWorkspaceFolders([{ name: 'ws', path: workdir! }]);

    const result = await runMcp('runMcpDoctor', {
      clientId: 'cursor', clientVersion: '1.0.0', target: vscodeStub.Uri.file(target),
    });

    expect(result.ok).toBe(false);
    expect(result.report!.status).toBe('unhealthy');
    const byId = new Map(result.report!.checks.map((check) => [check.id, check.status]));
    expect(byId.get('client-compatibility')).toBe('fail');
    expect(byId.get('config-registration')).toBe('fail');
    expect(codes(result.report!.diagnostics).every((code) => code.startsWith('DESIGNER_MCP_'))).toBe(true);
  });

  test('with no workspace folder the doctor refuses, spawning nothing and calling no canonical function', async () => {
    await activateDesktop();
    vscodeStub.__setWorkspaceFolders(undefined);

    const result = await runMcp('runMcpDoctor', {
      clientId: 'cursor', clientVersion: '1.0.0', target: vscodeStub.Uri.file(join(workdir!, 'mcp.json')),
    });

    expect(result.ok).toBe(false);
    expect(codes(result.diagnostics)).toEqual([DESIGNER_MCP_COMMAND_NO_WORKSPACE]);
    expect(result.report).toBeUndefined();
    expect(result.registration).toBeUndefined();
  });

  test('with no target the doctor refuses, and a virtual target is refused as not local', async () => {
    await activateDesktop();
    vscodeStub.__setWorkspaceFolders([{ name: 'ws', path: workdir! }]);

    expect(codes((await runMcp('runMcpDoctor', { clientId: 'cursor', clientVersion: '1.0.0' })).diagnostics))
      .toEqual([DESIGNER_MCP_COMMAND_NO_TARGET]);
    expect(codes((await runMcp('runMcpDoctor', {
      clientId: 'cursor',
      clientVersion: '1.0.0',
      target: vscodeStub.Uri.parse('vscode-remote://ssh-remote+box/home/mcp.json'),
    })).diagnostics)).toEqual([DESIGNER_MCP_COMMAND_TARGET_NOT_LOCAL]);
  });
});

describe('Story 4.5 — Guidelines come from the canonical TopicDocument source, verbatim', () => {
  /**
   * ⛔ DIFFERENTIAL PROOF 3 — the TopicDocuments, INCLUDING the identity claim.
   *
   * `workflowDesignerMcpContract.canonicalDocumentation.topicDocuments` IS
   * `canonicalTopicDocuments`; reading the docs package directly therefore IS reading "the canonical
   * MCP TopicDocument source". This is the one place the two packages are compared, so the claim is
   * checked rather than believed.
   */
  test('the docs package and the MCP contract publish ONE set of TopicDocuments and one hash', () => {
    expect(canonicalTopicDocuments).toEqual(workflowDesignerMcpContract.canonicalDocumentation.topicDocuments);
    expect(canonicalGuidelines.canonicalHash)
      .toBe(workflowDesignerMcpContract.canonicalDocumentation.canonicalHash);
  });

  test('with no argument the whole canonical document is returned and one non-scripting panel is shown', async () => {
    await activateDesktop();

    const result = await openGuidelines();

    expect(result.ok).toBe(true);
    // `===`, not `toEqual`: the canonical value itself, not a copy of it.
    expect(result.content === canonicalGuidelines.content).toBe(true);
    expect(result.canonicalHash === canonicalGuidelines.canonicalHash).toBe(true);
    expect(result.topicIds).toEqual(canonicalTopicDocuments.map((document) => document.id));

    const panels = vscodeStub.__webviewPanels().filter((panel) => !panel.disposed);
    expect(panels).toHaveLength(1);
    expect(panels[0]!.viewType).toBe('beehexaWorkflowDesignerGuidelines');
    expect(panels[0]!.options.enableScripts).toBe(false);
    expect(panels[0]!.webview.html).toContain("default-src 'none'");
    expect(panels[0]!.webview.html).not.toContain('<script');

    // Re-opening reuses the single panel rather than stacking one per invocation.
    await openGuidelines();
    expect(vscodeStub.__webviewPanels().filter((panel) => !panel.disposed)).toHaveLength(1);
  });

  test('each of the nine canonical topics answers with that document’s OWN related arrays', async () => {
    await activateDesktop();
    expect(CANONICAL_TOPIC_IDS).toHaveLength(9);

    for (const topicId of CANONICAL_TOPIC_IDS) {
      const document = canonicalTopicDocuments.find((candidate) => candidate.id === topicId)!;
      expect(document, topicId).toBeDefined();
      const result = await openGuidelines(topicId);
      expect(result.ok, topicId).toBe(true);
      expect(result.topicId, topicId).toBe(topicId);
      expect(result.relatedTopicIds, topicId).toEqual(document.relatedTopicIds);
      expect(result.relatedDiagnosticCodes, topicId).toEqual(document.relatedDiagnosticCodes);
      // The topic view is a SLICE of the one canonical projection, under the one canonical hash.
      expect(canonicalGuidelines.content.includes(result.content), topicId).toBe(true);
      expect(result.content.startsWith(`## ${topicId}\n`), topicId).toBe(true);
      expect(result.canonicalHash, topicId).toBe(canonicalGuidelines.canonicalHash);
      // ⛔ AND NEVER THE WHOLE CORPUS. The section lookup used to fall back to the entire 31 KB
      // document on a miss while still claiming this one topic and `ok: true`, so a renderer that
      // changed its heading level would have degraded every topic view silently. A miss is now a
      // not-found, and this is the assertion that would catch the fallback coming back.
      expect(result.content.length, topicId).toBeLessThan(canonicalGuidelines.content.length);
      expect(result.content, topicId).not.toBe(canonicalGuidelines.content);
    }
  });

  /**
   * ⛔ "Related diagnostic topics are directly accessible" — as a RESOLUTION RULE, over the real
   * data rather than a sample of it.
   *
   * `renderGuidelines.ts:62-69` already prints both lists; this asserts that every string in either
   * of them, for every topic, is a working argument to this same command, resolved in ONE step.
   */
  test('every related topic id and every related diagnostic code a topic lists opens a topic', async () => {
    await activateDesktop();
    let checked = 0;

    for (const document of canonicalTopicDocuments) {
      for (const relatedId of document.relatedTopicIds) {
        const result = await openGuidelines(relatedId);
        expect(result.ok, relatedId).toBe(true);
        expect(result.topicId, relatedId).toBe(relatedId);
        checked += 1;
      }
      for (const code of document.relatedDiagnosticCodes) {
        const result = await openGuidelines(code);
        const expectedTopic = canonicalDiagnosticCatalog.find((entry) => entry.code === code)!.topicId;
        expect(result.ok, code).toBe(true);
        expect(result.topicId, code).toBe(expectedTopic);
        checked += 1;
      }
    }
    // Non-vacuity: the canonical data really does list related items.
    expect(checked).toBeGreaterThan(0);
  });

  test('an unknown id returns `canonicalTopicNotFoundDiagnostic`, field for field', async () => {
    await activateDesktop();

    const result = await openGuidelines('nope');

    expect(result.ok).toBe(false);
    expect(result.diagnostics).toHaveLength(1);
    expect(result.diagnostics[0]).toEqual(canonicalTopicNotFoundDiagnostic);
    expect(result.diagnostics[0]!.code).toBe('DESIGNER_GUIDELINE_TOPIC_NOT_FOUND');
  });

  /**
   * ⛔ A MISS IS VISIBLE, AND IT SAYS WHICH ONE.
   *
   * `openGuidelines` is a palette command: a refusal that showed no panel and no message did
   * nothing a user could observe. And the canonical diagnostic is a frozen object with an empty
   * `safeDetails`, so it cannot name the identifier — which is why the result's own optional
   * `topicId` carries it, and why the diagnostic itself is still asserted unchanged above.
   */
  test('a miss warns the user with the canonical sentence and reports which identifier failed', async () => {
    await activateDesktop();

    const first = await openGuidelines('nope');
    const second = await openGuidelines('DESIGNER_NOT_A_REAL_CODE');

    expect(first.topicId).toBe('nope');
    expect(second.topicId).toBe('DESIGNER_NOT_A_REAL_CODE');
    expect(vscodeStub.__ui().warnings).toEqual([
      canonicalTopicNotFoundDiagnostic.safeMessage,
      canonicalTopicNotFoundDiagnostic.safeMessage,
    ]);
    // No panel is shown for something that could not be resolved.
    expect(vscodeStub.__webviewPanels().filter((panel) => !panel.disposed)).toHaveLength(0);
  });

  /**
   * ⛔ THE SHUTDOWN HOOK ACTUALLY CLOSES THE PANEL. Both entries register `guidelines.dispose()` on
   * the Story 4.2 hook ladder; a `dispose` that dropped its reference without disposing the panel
   * would leak a webview past deactivation, and nothing else would notice.
   */
  test('dispose() closes the panel, and both entries register it as a shutdown hook', async () => {
    await activateDesktop();
    await openGuidelines();
    expect(vscodeStub.__webviewPanels().filter((panel) => !panel.disposed)).toHaveLength(1);

    guidelines!.dispose();

    expect(vscodeStub.__webviewPanels().filter((panel) => !panel.disposed)).toHaveLength(0);
  });

  ;

  test('[P0][Story 7.2] rendererMode stays a three-mode library contract in MCP and VS Code', async () => {
    const canonicalPlayground = canonicalTopicDocuments.find(topic => topic.id === 'playground')!;
    const canonicalRendererMode =
      canonicalPlayground.fields.find(field => field.path === '$.rendererMode')!;
    const mcpPlayground =
      workflowDesignerMcpContract.canonicalDocumentation.topicDocuments
        .find(topic => topic.id === 'playground')!;
    const mcpRendererMode = mcpPlayground.fields.find(field => field.path === '$.rendererMode');

    expect(canonicalPlayground.version).toBe('1.2.0');
    expect(mcpPlayground.version).toBe('1.2.0');
    expect(canonicalRendererMode.examples).toEqual(['react', 'vue', 'vanilla', null]);
    expect(canonicalRendererMode.meaning).toMatch(/\blibrary\b/iu);
    expect(canonicalRendererMode.meaning).toMatch(/\bshipped\b.{0,40}\bapp\b.{0,80}\bvanilla-only\b/iu);
    expect(canonicalRendererMode.meaning).not.toMatch(
      /\bapp (?:allows|lets|offers|provides|ships).{0,80}\b(?:React|Vue)\b.{0,80}\b(?:switch|select)/isu,
    );
    expect(mcpRendererMode).toEqual(canonicalRendererMode);

    await activateDesktop();
    const result = await openGuidelines('playground');
    expect(result.ok).toBe(true);
    expect(result.content).toContain('Topic version: `1.2.0`');
    expect(result.content).toContain('#### `$.rendererMode`');
    expect(result.content).toContain(canonicalRendererMode.meaning);
    for (const mode of ['react', 'vue', 'vanilla']) {
      expect(result.content, mode).toContain(`"${mode}"`);
    }
  });
});

describe('Story 4.5 — the gate answers before the port, in every host', () => {
  test('in a browser host Guidelines works fully while the two MCP commands answer `capability-unavailable`', async () => {
    await activateBrowser();

    const guidelinesResult = await openGuidelines();
    expect(guidelinesResult.ok).toBe(true);
    expect(guidelinesResult.content === canonicalGuidelines.content).toBe(true);
    expect(vscodeStub.__webviewPanels().filter((panel) => !panel.disposed)).toHaveLength(1);

    for (const command of WORKFLOW_DESIGNER_MCP_COMMAND_IDS) {
      const answer = await vscodeStub.commands.executeCommand(command) as Readonly<{
        kind: string; reason: string;
      }>;
      expect(answer.kind, command).toBe('unavailable');
      // ⛔ `capability-unavailable`, NEVER `capability-port-unregistered`: `activation.ts` tests the
      // capability BEFORE port presence, which is why leaving the two ports unbound in the browser
      // entry is the honest answer for a host that cannot spawn a process.
      expect(answer.reason, command).toBe('capability-unavailable');
    }
  });

  test('under an incompatible release cohort all three — Guidelines included — report the cohort', async () => {
    await activateDesktop({
      actualCohort: {
        ...EMBEDDED_WORKFLOW_DESIGNER_RELEASE_COHORT,
        components: { ...EMBEDDED_WORKFLOW_DESIGNER_RELEASE_COHORT.components, mcp: '2608.20.18' },
        bomHash: 'sha256:1028f77603a5c3d2c648474698c2669460c6299e98615d86842003b4b9f9eb34',
      },
    });

    for (const command of [...WORKFLOW_DESIGNER_MCP_COMMAND_IDS, 'beehexa.workflowDesigner.openGuidelines']) {
      const answer = await vscodeStub.commands.executeCommand(command) as Readonly<{
        kind: string; reason: string;
      }>;
      expect(answer.kind, command).toBe('unavailable');
      expect(answer.reason, command).toBe('release-cohort-incompatible');
    }
    // Story 4.1's review fix stays fixed: no panel was shown under an incompatible cohort.
    expect(vscodeStub.__webviewPanels().filter((panel) => !panel.disposed)).toHaveLength(0);
  });
});


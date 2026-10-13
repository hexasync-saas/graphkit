/**
 * Story 4.5 — `registerMcp` and `runMcpDoctor`, bound to the CANONICAL Story 3.5 symbols.
 *
 * ⛔ NODE-ONLY BY DESIGN AND BY NAME, and exempted in `scripts/check-web-bundle.mjs`'s
 * `NODE_ONLY_FILES` by FULL repo-relative path on exactly the terms the Story 4.2 pair is:
 * `test/webHostPurity.spec.ts` asserts that `extension.node.ts` is its ONLY importer, and that this
 * is the only module in the repository that value-imports `@beehexa/workflow-designer-mcp`'s root
 * entry. Without that assertion the exemption is a hole — the MCP package declares
 * `hexasync.host: "node"`, which makes its `node:child_process` / `node:fs` / `node:crypto` invisible
 * to the web guard's SOURCE scan, so a stray import elsewhere would fail only in
 * `dist/extension.browser.js`, one build later, in the host nobody runs locally.
 *
 * ⛔ THE PACKAGE IS LOADED LAZILY, INSIDE THE HANDLERS. `@beehexa/workflow-designer-mcp`'s root
 * entry runs `readFileSync` + `JSON.parse` at MODULE SCOPE and THROWS when its manifest has no
 * version (`index.ts:46-57`). A top-level import would turn a packaging accident into a failed
 * activation for every registered command; a lazy one degrades exactly one command, as
 * `DESIGNER_MCP_COMMAND_PACKAGE_UNAVAILABLE`.
 *
 * ⛔ NOTHING HERE PARSES, MERGES OR WRITES A CLIENT CONFIG. "Unrelated configuration is preserved"
 * is already implemented, and proven, inside `installWorkflowDesignerMcpRegistration`: `cloneRecord`
 * in `mergeJsonConfig` / `mergeTomlConfig` replaces only `table['beehexa-workflow-designer']`, and
 * the staged re-parse compares `withoutIntendedEntry(before)` against `withoutIntendedEntry(staged)`
 * with `isDeepStrictEqual` and THROWS before committing if anything else moved. This module's only
 * contribution is the `expectedTargetSha256` compare-and-swap input. There is no `JSON.parse` of a
 * config here, no `smol-toml` import, no merge helper and no `writeFile` — and
 * `mcpGuidelines.atdd.spec.ts` asserts all four absences against this source.
 *
 * ⛔ THIS MODULE BUILDS NO DESCRIPTOR OF ITS OWN. It calls the canonical
 * `resolveWorkflowDesignerMcpLaunchDescriptor()`, which is the SAME EXPRESSION `isPackageOwnedLaunch`
 * checks against, so the generator and the checker cannot disagree — there is only one of them.
 * The descriptor is `{ command: process.execPath, args: [<package's own dist/stdio.js>],
 * env: { ELECTRON_RUN_AS_NODE: '1' } }` and nothing else. ⚠️ No `cwd`: the doctor is given the
 * workspace path through its own `workspacePath` input rather than through the descriptor.
 *
 * ⛔ THE `env` IS LOAD-BEARING, NOT DECORATION. On a DESKTOP extension host `process.execPath` is
 * the ELECTRON binary; VS Code's own `extensionHostProcess.js` sets `ELECTRON_RUN_AS_NODE = '1'`
 * into THIS process's environment so that extensions spawning `execPath` get Node. That is an
 * ambient fact of this process and its children — and the descriptor is NOT a child of this
 * process: it is written into a third-party client's config and spawned later, by that client,
 * possibly after VS Code has exited. Without the variable carried explicitly, the measured result
 * of `<execPath> <stdio.js>` is a VS Code GUI window and silence on stdout. On a remote/serve-web
 * host `execPath` is a plain node binary and the variable is simply ignored, so one shape is
 * correct on both.
 */
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as vscode from 'vscode';
import {
  DESIGNER_MCP_COMMAND_NO_TARGET,
  DESIGNER_MCP_COMMAND_NO_WORKSPACE,
  DESIGNER_MCP_COMMAND_PACKAGE_FAILED,
  DESIGNER_MCP_COMMAND_PACKAGE_UNAVAILABLE,
  DESIGNER_MCP_COMMAND_TARGET_NOT_LOCAL,
  DESIGNER_MCP_COMMAND_TARGET_UNREADABLE,
  mcpCommandDiagnostic,
  WORKFLOW_DESIGNER_MCP_NATIVE_CLIENT_ID,
  WORKFLOW_DESIGNER_MCP_NATIVE_CLIENT_WARNING,
  type WorkflowDesignerMcpCommandCode,
  type WorkflowDesignerMcpCommandId,
  type WorkflowDesignerMcpCommandResult,
} from './mcpCommandContracts.js';

/** The slice of `vscode.window` a refusal reaches for, declared structurally for test doubles. */
export interface WorkflowDesignerMcpWindowHost {
  showWarningMessage(message: string): Thenable<string | undefined>;
}

/** The slice of `vscode.workspace` the doctor's workspace path comes from. */
export interface WorkflowDesignerMcpWorkspaceHost {
  readonly workspaceFolders: readonly Readonly<{ uri: vscode.Uri }>[] | undefined;
}

export interface WorkflowDesignerMcpBridge {
  readonly registerMcp: (request?: unknown) => Promise<WorkflowDesignerMcpCommandResult>;
  readonly runMcpDoctor: (request?: unknown) => Promise<WorkflowDesignerMcpCommandResult>;
  /**
   * The CANONICAL launch descriptor, for the native `mcpServerDefinitionProviders` provider.
   *
   * ⛔ IT LIVES HERE AND NOWHERE ELSE, and that is the point of exposing it rather than letting
   * `mcpProvider.node.ts` build one. This module is already the single value-importer of
   * `@beehexa/workflow-designer-mcp`'s root entry — `test/webHostPurity.spec.ts` asserts exactly
   * that, because the package declares `hexasync.host: "node"` and its builtins are therefore
   * invisible to the web guard's source scan — and it already owns the staged-vs-workspace specifier
   * resolution (`resolveMcpPackageSpecifier`) that makes a packaged VSIX load `dist/mcp/dist/`. A
   * provider that hand-rolled `{ command: process.execPath, args: [...] }` would be a SECOND
   * expression for the one thing `isPackageOwnedLaunch` checks against, which is the disagreement
   * this package has already written down twice that it will not have.
   *
   * `undefined` — never a throw — when the package cannot be loaded or threw: the provider's honest
   * answer is then "no server offered", not a dark extension.
   */
  readonly resolveLaunchDescriptor: () => Promise<WorkflowDesignerMcpLaunchDescriptor | undefined>;
}

type McpPackage = typeof import('@beehexa/workflow-designer-mcp');

/**
 * Derived from the package's own export rather than imported, so this module gains no second
 * reference to the specifier and the web guard's sweep keeps its single expected hit.
 */
type WorkflowDesignerMcpLaunchDescriptor =
  ReturnType<McpPackage['resolveWorkflowDesignerMcpLaunchDescriptor']>;

/**
 * ⛔ THE LAUNCH MODE, PASSED POSITIONALLY AND TOLERANT OF BOTH SIGNATURES.
 *
 * `resolveWorkflowDesignerMcpLaunchDescriptor` is today a zero-argument function
 * (`clientRegistration.ts`), and a concurrent change introduces a launch-MODE parameter whose
 * `'extension-owned'` value names precisely this caller: a server the EXTENSION launches, out of its
 * own bundle. An extra argument to a zero-parameter JavaScript function is ignored, so one call site
 * is correct before and after — and `'extension-owned'` is the mode this provider wants either way,
 * because the provider's whole premise is that the extension owns the process.
 */
const EXTENSION_OWNED_LAUNCH_MODE = 'extension-owned' as const;

/** The call that works against both signatures. See `EXTENSION_OWNED_LAUNCH_MODE`. */
const canonicalLaunch = (mcp: McpPackage): WorkflowDesignerMcpLaunchDescriptor =>
  (mcp.resolveWorkflowDesignerMcpLaunchDescriptor as
    (mode?: typeof EXTENSION_OWNED_LAUNCH_MODE) => WorkflowDesignerMcpLaunchDescriptor)(
      EXTENSION_OWNED_LAUNCH_MODE,
    );

/**
 * ⛔ THE SPECIFIER IS A RUNTIME VARIABLE, AND THAT IS LOAD-BEARING — measured, not stylistic.
 *
 * `scripts/build.mjs` bundles `extension.node.ts` as **CJS** (`format: 'cjs'`, `target: 'node16'`),
 * and `@beehexa/workflow-designer-mcp` cannot be inlined into CJS at all: `clientRegistration.ts:142`
 * reads its own manifest with a TOP-LEVEL `await`, and esbuild answers *"Top-level await is currently
 * not supported with the cjs output format"*. Written as a literal,
 * `await import('@beehexa/workflow-designer-mcp')` is inlined by the bundler and the extension build
 * FAILS. Written as a variable it stays a runtime load, which is what this file wants anyway.
 *
 * ⛔ AND THE VARIABLE NOW HAS TWO ANSWERS, resolved in this order (Story 4.6):
 *
 * 1. **The staged copy.** `scripts/build.mjs` bundles the MCP package separately, as ESM, into
 *    `dist/mcp/dist/` beside a verbatim `dist/mcp/package.json`, so a packaged VSIX carries the whole
 *    server. When that file is on disk it is loaded through its `file://` URL — the layout mirrors the
 *    package's own, so `resolveWorkflowDesignerMcpStdioEntrypoint`'s
 *    `new URL('../dist/stdio.js', import.meta.url)` and `clientRegistration.ts`'s
 *    `new URL('../package.json', import.meta.url)` resolve to staged files with neither expression
 *    changing, and `isPackageOwnedLaunch` therefore still agrees with the resolver.
 * 2. **The workspace package.** Under vitest and in a dev host there is no `dist/mcp`, so the bare
 *    specifier resolves the real workspace package — which is where `mcpGuidelines.atdd.spec.ts`
 *    proves every equivalence claim.
 *
 * A host with neither still degrades honestly to `DESIGNER_MCP_COMMAND_PACKAGE_UNAVAILABLE`; that is
 * no longer the expected packaged answer, and the desktop host smoke asserts it is not.
 */
const MCP_PACKAGE_FALLBACK_SPECIFIER = '@beehexa/workflow-designer-mcp';

/**
 * ⚠️ `__dirname` is probed with `typeof`, never read directly: this module is compiled to CJS for the
 * packaged host (where it is the extension's `dist/` directory) but is executed as ESM source under
 * vitest, where the identifier does not exist at all and a bare read would be a `ReferenceError`.
 */
const resolveMcpPackageSpecifier = (): string => {
  const directory: unknown = typeof __dirname === 'string' ? __dirname : undefined;
  if (typeof directory !== 'string') return MCP_PACKAGE_FALLBACK_SPECIFIER;
  const staged = join(directory, 'mcp', 'dist', 'index.js');
  return existsSync(staged) ? pathToFileURL(staged).href : MCP_PACKAGE_FALLBACK_SPECIFIER;
};

type RequestRecord = Readonly<Record<string, unknown>>;

/** A filesystem error, as opposed to a throw from inside the canonical package. */
const isErrno = (error: unknown): boolean =>
  typeof (error as NodeJS.ErrnoException | undefined)?.code === 'string';

const asRecord = (value: unknown): RequestRecord =>
  value !== null && typeof value === 'object' ? value as RequestRecord : Object.freeze({});

const refusal = (
  command: WorkflowDesignerMcpCommandId,
  code: WorkflowDesignerMcpCommandCode,
): WorkflowDesignerMcpCommandResult => Object.freeze({
  ok: false as const,
  command,
  diagnostics: Object.freeze([mcpCommandDiagnostic(code)]),
});

/**
 * The target a command was given, as an absolute LOCAL path — or the reason it is not one.
 *
 * ⛔ THE SCHEME IS CHECKED, NOT ASSUMED. Three of this extension's four hosts use `file://`, and the
 * browser one uses `vscode-vfs://` / `vscode-remote://`, which name files only the editor's own
 * provider can see. `installWorkflowDesignerMcpRegistration` opens, locks, stages and renames
 * through `node:fs`, so a virtual URI must be refused HERE rather than silently written to a
 * same-named local path that is a different file.
 *
 * ⚠️ A `vscode.Uri` is converted through `fsPath`, never by string surgery — the repository rule
 * that exists because a `slice` turned `file:///d%3A/...` into `/d:/...` on Windows.
 *
 * ⛔ THE PATH SHAPE IS TESTED BEFORE THE SCHEME, and that order is the whole of a Windows defect.
 * `C:\Users\me\.cursor\mcp.json` matches ANY "starts with a scheme-ish token then a colon" probe:
 * it parses to scheme `c`, which is not `file`, so EVERY string target on Windows was refused as
 * not local. Tightening the token quantifier does not fix it — `c+:` is a legal scheme shape and a
 * legal drive letter is not — so absoluteness is decided first, and the scheme probe that follows
 * requires `://` rather than a bare colon.
 */
const WINDOWS_ABSOLUTE = /^[a-zA-Z]:[\\/]/;

/**
 * Absolute on THIS host, or absolute on Windows.
 *
 * `node:path`'s `isAbsolute` is the platform's own, so on a Linux runner it says `false` to a drive
 * letter — which would make a Windows-shaped assertion pass vacuously everywhere. The drive-letter
 * shape is therefore matched as a pure string, the way `test/localFileAccess.spec.ts` asserts both
 * platforms' shapes.
 */
const isAbsoluteLocalPath = (path: string): boolean =>
  WINDOWS_ABSOLUTE.test(path) || isAbsolute(path);

const localTargetPath = (target: unknown): string | WorkflowDesignerMcpCommandCode => {
  if (target === undefined || target === null || target === '') {
    return DESIGNER_MCP_COMMAND_NO_TARGET;
  }
  let uri: vscode.Uri | undefined;
  if (typeof target === 'string') {
    if (isAbsoluteLocalPath(target)) return target;
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(target)) uri = vscode.Uri.parse(target);
    else return DESIGNER_MCP_COMMAND_TARGET_NOT_LOCAL;
  } else if (typeof (target as { scheme?: unknown }).scheme === 'string') {
    uri = target as vscode.Uri;
  } else {
    return DESIGNER_MCP_COMMAND_TARGET_NOT_LOCAL;
  }
  if (uri.scheme !== 'file') return DESIGNER_MCP_COMMAND_TARGET_NOT_LOCAL;
  const path = uri.fsPath;
  return isAbsoluteLocalPath(path) ? path : DESIGNER_MCP_COMMAND_TARGET_NOT_LOCAL;
};

/**
 * The compare-and-swap input, and the ONLY byte this module reads from a client config.
 *
 * It is a hash, never a parse: the installer re-reads and re-parses the file under its own lock, and
 * an extension that decoded the document first would be a second parser with a second opinion.
 *
 * ⛔ ONLY `ENOENT` IS `'absent'`. That sentinel tells the installer there is no file here, which is
 * the one input that DISARMS the compare-and-swap this function exists to arm — so mapping `EACCES`,
 * `EISDIR` or `EIO` onto it would answer "create it" for a file that is there and unreadable.
 * Anything else throws and becomes `DESIGNER_MCP_COMMAND_TARGET_UNREADABLE`.
 */
const expectedTargetSha256 = async (targetPath: string): Promise<string | 'absent'> => {
  try {
    return createHash('sha256').update(await readFile(targetPath)).digest('hex');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return 'absent';
    throw error;
  }
};

export const createWorkflowDesignerMcpBridge = (
  options: Readonly<{
    window?: WorkflowDesignerMcpWindowHost;
    workspace?: WorkflowDesignerMcpWorkspaceHost;
  }> = {},
): WorkflowDesignerMcpBridge => {
  const window = options.window ?? vscode.window;
  const workspace = options.workspace ?? vscode.workspace;

  const refuse = (
    command: WorkflowDesignerMcpCommandId,
    code: WorkflowDesignerMcpCommandCode,
  ): WorkflowDesignerMcpCommandResult => {
    const result = refusal(command, code);
    // The sentence is the frozen one from the contracts module — never an interpolated path.
    // ⚠️ `.catch`, not `void`: `void` silences the LINT, not an unhandled rejection, and a host whose
    // notification promise rejects must not take the extension host down over a warning toast.
    Promise.resolve(window.showWarningMessage(
      (result.diagnostics[0] as Readonly<{ safeMessage: string }>).safeMessage,
    )).catch(() => undefined);
    return result;
  };

  /**
   * ⛔ Lazy, per call, and never cached as a rejected promise. See the module docblock.
   *
   * ⛔ AND RESOLUTION FAILURE IS TOLD APART FROM EXECUTION FAILURE. `ERR_MODULE_NOT_FOUND` /
   * `MODULE_NOT_FOUND` means the package is not in this host at all — the recorded Story 4.6
   * residual, whose fix is to ship it. Anything else means it IS here and threw: the root entry
   * `JSON.parse`s its own manifest at module scope and throws on a missing version, and a broken
   * transitive looks the same. Reporting both as "unavailable" is the collapse the module's own
   * docblock argues against.
   */
  const loadPackage = async (): Promise<McpPackage | WorkflowDesignerMcpCommandCode> => {
    try {
      const specifier = resolveMcpPackageSpecifier();
      return await import(specifier) as McpPackage;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      return code === 'ERR_MODULE_NOT_FOUND' || code === 'MODULE_NOT_FOUND'
        ? DESIGNER_MCP_COMMAND_PACKAGE_UNAVAILABLE
        : DESIGNER_MCP_COMMAND_PACKAGE_FAILED;
    }
  };

  const registerMcp = async (request?: unknown): Promise<WorkflowDesignerMcpCommandResult> => {
    const command = 'beehexa.workflowDesigner.registerMcp' as const;
    const input = asRecord(request);
    const install = input.install === true;
    // ⛔ THE TARGET IS RESOLVED BEFORE THE PACKAGE IS LOADED, so "no package call" is a structural
    // fact rather than a promise: neither refusal below can reach a canonical function.
    let targetPath: string | undefined;
    if (install) {
      const resolved = localTargetPath(input.target);
      if (resolved === DESIGNER_MCP_COMMAND_NO_TARGET
        || resolved === DESIGNER_MCP_COMMAND_TARGET_NOT_LOCAL) {
        return refuse(command, resolved);
      }
      targetPath = resolved;
    }
    const mcp = await loadPackage();
    if (typeof mcp === 'string') return refuse(command, mcp);
    // ⛔ UNVALIDATED ON PURPOSE. `generateWorkflowDesignerMcpRegistration` is the canonical
    // validator: it answers `DESIGNER_MCP_CLIENT_CONFIG_INVALID` for metadata that is not a safe
    // string. Explicitly unsupported clients remain refused; unmeasured versions/platforms of a
    // supported profile produce manual/unverified guidance. A pre-check would invent a second matrix.
    //
    // ⚠️ GUARDED, THOUGH: a command must answer a typed refusal, never reject with a raw exception.
    // `expectedTargetSha256` throws for an unreadable target, and a canonical function that threw is
    // a broken package rather than a rejected registration.
    let registration;
    let installed;
    try {
      registration = mcp.generateWorkflowDesignerMcpRegistration({
        clientId: input.clientId as string,
        clientVersion: input.clientVersion as string,
        scope: input.scope === 'user' ? 'user' : 'workspace',
        platform: process.platform,
        launch: canonicalLaunch(mcp),
      });
      if (targetPath !== undefined) {
        installed = await mcp.installWorkflowDesignerMcpRegistration({
          registration,
          targetPath,
          expectedTargetSha256: await expectedTargetSha256(targetPath),
        });
      }
    } catch (error) {
      return refuse(command, isErrno(error)
        ? DESIGNER_MCP_COMMAND_TARGET_UNREADABLE
        : DESIGNER_MCP_COMMAND_PACKAGE_FAILED);
    }
    /**
     * ⛔ THE NATIVE PROVIDER DECONFLICTION, and it ANNOTATES — it does not refuse.
     *
     * `contributes.mcpServerDefinitionProviders` already offers this exact server to THIS editor, so
     * `vscode-copilot` configuration written here produces a second row for one server. The warning
     * is raised whether or not `install` was asked for, because the generated `configText` is a
     * copy-paste instruction and lands in the same file by hand.
     *
     * ⚠️ NOTHING CANONICAL MOVES. `ok`, `registration`, `install` and `diagnostics` are exactly what
     * they were — `mcpGuidelines.atdd.spec.ts` compares all four against the canonical functions over
     * every shipped client id — and no diagnostic is appended, because the four extension-local codes
     * are a closed list and this is not a refusal.
     */
    const nativeDuplicate = input.clientId === WORKFLOW_DESIGNER_MCP_NATIVE_CLIENT_ID;
    if (nativeDuplicate) {
      // `.catch`, not `void`, for the reason `refuse` gives: a rejected toast must not reach the host.
      Promise.resolve(window.showWarningMessage(WORKFLOW_DESIGNER_MCP_NATIVE_CLIENT_WARNING))
        .catch(() => undefined);
    }
    const annotation = nativeDuplicate ? { nativeProviderDuplicate: true as const } : {};
    if (installed === undefined) {
      return Object.freeze({
        // See `mcpCommandContracts.ts` on why `ok` has three rules: `manual` IS a success here.
        ok: registration.status !== 'unsupported',
        command,
        registration,
        ...annotation,
        // The canonical result's own ordered diagnostics, untouched.
        diagnostics: registration.diagnostics,
      });
    }
    return Object.freeze({
      ok: installed.status === 'installed',
      command,
      registration,
      install: installed,
      ...annotation,
      diagnostics: installed.diagnostics,
    });
  };

  const runMcpDoctor = async (request?: unknown): Promise<WorkflowDesignerMcpCommandResult> => {
    const command = 'beehexa.workflowDesigner.runMcpDoctor' as const;
    const input = asRecord(request);
    // ⛔ WORKSPACE FIRST, because `runWorkflowDesignerMcpDoctor` SPAWNS the server: the honest
    // answer for a window with no folder is a refusal, not a child process measuring nothing.
    const folder = workspace.workspaceFolders?.[0];
    if (folder === undefined) return refuse(command, DESIGNER_MCP_COMMAND_NO_WORKSPACE);
    const resolved = localTargetPath(input.target);
    if (resolved === DESIGNER_MCP_COMMAND_NO_TARGET
      || resolved === DESIGNER_MCP_COMMAND_TARGET_NOT_LOCAL) {
      return refuse(command, resolved);
    }
    const mcp = await loadPackage();
    if (typeof mcp === 'string') return refuse(command, mcp);
    let registration;
    let report;
    try {
      registration = mcp.generateWorkflowDesignerMcpRegistration({
        clientId: input.clientId as string,
        clientVersion: input.clientVersion as string,
        scope: input.scope === 'user' ? 'user' : 'workspace',
        platform: process.platform,
        launch: canonicalLaunch(mcp),
      });
      // ⛔ THREE INPUTS AND NO MORE. `safeRegistrationFromConfig` reads and decodes the target
      // ITSELF (`clientRegistration.ts:861-877`), which is precisely why this module never does.
      report = await mcp.runWorkflowDesignerMcpDoctor({
        registration,
        targetPath: resolved,
        workspacePath: folder.uri.fsPath,
      });
    } catch {
      // A canonical function that threw is a broken package, and the command still answers typed.
      return refuse(command, DESIGNER_MCP_COMMAND_PACKAGE_FAILED);
    }
    return Object.freeze({
      ok: report.status === 'healthy',
      command,
      registration,
      // Every check, in order, with its own status and `observed` metadata — never filtered,
      // re-ordered, invented or masked as success.
      report,
      diagnostics: report.diagnostics,
    });
  };

  /**
   * ⛔ IT NEVER THROWS AND IT NEVER WARNS. This is called by the editor, not by a user: there is no
   * command invocation to refuse and no toast that would mean anything. A host without the packaged
   * MCP server degrades to "no server offered", which `mcpProvider.node.ts` logs.
   */
  const resolveLaunchDescriptor = async (): Promise<WorkflowDesignerMcpLaunchDescriptor | undefined> => {
    const mcp = await loadPackage();
    if (typeof mcp === 'string') return undefined;
    try {
      return canonicalLaunch(mcp);
    } catch {
      return undefined;
    }
  };

  return Object.freeze({ registerMcp, runMcpDoctor, resolveLaunchDescriptor });
};

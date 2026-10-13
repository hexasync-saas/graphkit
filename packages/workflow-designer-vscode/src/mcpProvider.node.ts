/**
 * Zero-configuration MCP for the dedicated Workflow Designer extension: the editor is TOLD the
 * server exists, instead of a user being asked to write a config file naming it.
 *
 * ### What this adds that `registerMcp` cannot
 *
 * `beehexa.workflowDesigner.registerMcp` generates — and, for a `supported` client, installs —
 * configuration into a THIRD-PARTY client's file. That is the right answer for Cursor, Claude Code,
 * Codex and Windsurf, and it is a poor one for the editor the extension is already running inside:
 * it needs a command invocation, a client id, a target path, and a user who knows all three.
 * `contributes.mcpServerDefinitionProviders` needs none of them — VS Code asks this provider what
 * servers exist and launches the one it names out of the extension's own bundle.
 *
 * ### ⛔ Node host only, and wired from `extension.node.ts` alone
 *
 * A stdio server is a CHILD PROCESS and a web extension host has none to give. This module is
 * therefore imported by `extension.node.ts` and by nothing else — never `activation.ts`, never
 * `extension.browser.ts`. `test/webHostPurity.spec.ts` asserts that import graph; it is not a
 * convention kept by comment.
 *
 * ⚠️ It imports no Node builtin, on purpose. The descriptor it needs is resolved by
 * `mcpBridge.node.ts` (which is the single value-importer of `@beehexa/workflow-designer-mcp`, and
 * which already owns the staged-VSIX-vs-workspace specifier resolution) and handed in as a function.
 * So this file stays out of `check-web-bundle.mjs`'s `NODE_ONLY_FILES` — it needs no exemption,
 * because there is nothing in it to exempt. Node-only by WIRING, proved by the import-graph test,
 * rather than by an allowlist entry.
 *
 * ### ⛔ Registration happens AT ACTIVATION, and that is not a violation of this package's
 * lazy-module discipline
 *
 * `extension.node.ts` defers five bridge factories behind `lazyModule` because each one reaches the
 * playground barrel and through it `vue` / `@vue-flow/core` / `react-dom` / `@xyflow/react` — 365–388
 * ms of the ~390 ms cold `require()`. A provider cannot be deferred to "first invocation": there is no
 * command to invoke, and a provider registered after the editor has already asked is a provider the
 * editor never sees. The reconciliation is that the COST is what gets deferred, not the registration:
 * this module's entire static closure is `vscode`, and the only expensive thing — loading the MCP
 * package to resolve the launch descriptor — happens inside `provideMcpServerDefinitions`, which the
 * editor calls after activation has long returned. Activation pays a `registerMcpServerDefinitionProvider`
 * call and an `EventEmitter`.
 *
 * ### One server per workspace folder
 *
 * A tool answer is about *a project*. One server holding every folder of a multi-root workspace would
 * have to pick one per call with no basis for the choice, so roots are explicit: one definition per
 * `file://` folder, and a folder added or removed re-fires `onDidChangeMcpServerDefinitions`.
 */
import * as vscode from 'vscode';
import {
  WORKFLOW_DESIGNER_MCP_PROVIDER_ID,
  WORKFLOW_DESIGNER_MCP_SERVER_LABEL,
} from './mcpCommandContracts.js';

/** The launch descriptor shape, structurally, so this module imports no MCP package type. */
export interface WorkflowDesignerMcpProviderLaunch {
  readonly command: string;
  readonly args: readonly string[];
  readonly env?: Readonly<Record<string, string>>;
}

/** The slice of `vscode.OutputChannel` a log line reaches for, declared structurally for doubles. */
export interface WorkflowDesignerMcpProviderLog {
  appendLine(value: string): void;
}

export interface WorkflowDesignerMcpProviderOptions {
  /**
   * ⛔ INJECTED, NEVER BUILT HERE. See `WorkflowDesignerMcpBridge.resolveLaunchDescriptor`:
   * `isPackageOwnedLaunch` in the MCP package checks a descriptor against ONE expression, and a
   * second expression here could only ever disagree with it.
   */
  readonly resolveLaunch: () => Promise<WorkflowDesignerMcpProviderLaunch | undefined>;
  readonly log?: WorkflowDesignerMcpProviderLog;
}

type ProviderContext = Readonly<{
  readonly extension: Readonly<{ packageJSON: Readonly<Record<string, unknown>> }>;
}>;

const versionOf = (context: ProviderContext): string | undefined => {
  const version = context.extension.packageJSON.version;
  return typeof version === 'string' ? version : undefined;
};

/**
 * Registers the native provider, and returns the disposables the caller must own.
 *
 * ⛔ IT CANNOT THROW. The return value is pushed into `context.subscriptions` inside `activate`, where
 * a throw propagates out of activation and darks every one of the thirteen registered commands. Both
 * failure modes degrade to `[]`: an API that is not there, and an API that refuses.
 */
export const registerWorkflowDesignerMcpServerProvider = (
  context: ProviderContext,
  options: WorkflowDesignerMcpProviderOptions,
): readonly vscode.Disposable[] => {
  const log = options.log;
  const note = (message: string): void => log?.appendLine(`[mcp-provider] ${message}`);

  /**
   * ⚠️ GUARDED, AND THE GUARD IS NOT DECORATIVE. `registerMcpServerDefinitionProvider` arrived in
   * VS Code 1.101 and this extension's `engines.vscode` floor is `^1.90.0` — frozen by
   * `extensionInstallation.atdd.spec.ts`, and deliberately low because the other twelve commands work
   * there. So an editor WITHOUT this API is not a hypothetical older host, it is inside the declared
   * support range; and a `code-server` build pinned to an earlier API is a real configuration besides.
   * The honest degradation is "no native server offered" — `registerMcp` still configures this editor
   * by hand there, which is exactly why that capability was annotated rather than removed.
   */
  const lm = vscode.lm as Partial<typeof vscode.lm> | undefined;
  if (typeof lm?.registerMcpServerDefinitionProvider !== 'function') {
    note(
      'this VS Code has no MCP server definition provider API — no server is offered natively. '
      + 'Run “Beehexa Workflow Designer: Register MCP Client” to configure this editor by hand.',
    );
    return [];
  }

  const changed = new vscode.EventEmitter<void>();

  let registration: vscode.Disposable;
  try {
    registration = lm.registerMcpServerDefinitionProvider(WORKFLOW_DESIGNER_MCP_PROVIDER_ID, {
      onDidChangeMcpServerDefinitions: changed.event,
      provideMcpServerDefinitions: async () => {
        const folders = vscode.workspace.workspaceFolders ?? [];

        /**
         * ⛔ ONLY `file://` FOLDERS GET A SERVER.
         *
         * Over Remote-SSH the extension host runs on the remote and the folder is a remote `file://`
         * path, which is exactly right. A `vscode-vfs://` folder — a GitHub repo opened in the
         * browser — has no path a child process could ever open, and handing one to the server would
         * produce something that looks healthy and answers "not found" for every profile in it.
         * Declining is the honest answer, and each decline is logged by name.
         */
        const local = folders.filter((folder) => folder.uri.scheme === 'file');
        for (const folder of folders) {
          if (folder.uri.scheme !== 'file') {
            note(
              `${folder.name} is a ${folder.uri.scheme}:// folder — a local server process cannot `
              + 'read it, so no MCP server is offered for it.',
            );
          }
        }
        if (local.length === 0) return [];

        // ⛔ RESOLVED ONCE PER CALL, not once per folder: it is the same bundled server for all of
        // them, and loading the MCP package N times to learn the same path N times is waste.
        const launch = await options.resolveLaunch();
        if (launch === undefined) {
          note(
            'the bundled MCP server could not be located in this host, so no server is offered. '
            + 'Reinstalling the extension is the fix.',
          );
          return [];
        }

        const version = versionOf(context);
        return local.map((folder) =>
          new vscode.McpStdioServerDefinition(
            /**
             * Folder-qualified ONLY when it has to be. A single-folder window is the common case and
             * deserves the product's own name; a multi-root workspace gets one server per folder, and
             * identical rows there would be unusable.
             */
            local.length > 1
              ? `${WORKFLOW_DESIGNER_MCP_SERVER_LABEL} — ${folder.name}`
              : WORKFLOW_DESIGNER_MCP_SERVER_LABEL,
            launch.command,
            // ⛔ THE ROOT IS APPENDED TO THE CANONICAL ARGS, never substituted for them: the
            // descriptor's own `args` are the server entrypoint `isPackageOwnedLaunch` pins.
            [...launch.args, '--root', folder.uri.fsPath],
            // ⛔ `ELECTRON_RUN_AS_NODE` RIDES ALONG. On a desktop host `launch.command` is the
            // ELECTRON binary, and without the variable the measured result of running it is a
            // VS Code window and silence on stdout. On a remote/serve-web host it is a plain node
            // binary and the variable is ignored, so one shape is correct on both.
            { ...launch.env },
            version,
          ),
        );
      },
    });
  } catch (error) {
    note(
      `the MCP server could not be offered — ${
        error instanceof Error ? error.message : String(error)
      }. Every other command is unaffected.`,
    );
    changed.dispose();
    return [];
  }

  // A folder added or removed changes the server list, and the editor only asks again when told.
  const folders = vscode.workspace.onDidChangeWorkspaceFolders(() => changed.fire());

  note('the Beehexa Workflow Designer MCP server is offered to this editor, with no setup.');
  return [registration, folders, changed];
};

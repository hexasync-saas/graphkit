/**
 * Story 4.5 — the `installIntellisensePack` capability port.
 *
 * ⚠️ BUILTIN-FREE BY CONTRACT, WITH NO EXEMPTION TO ADD. `extension.browser.ts` binds this port, so
 * a single `node:*` import here fails `scripts/check-web-bundle.mjs` by name and
 * `test/webHostPurity.spec.ts` beside it. The frozen `when` clause is `canUseWorkspaceFs`, not
 * `canRunProcesses`, precisely so the command is visible and works in code-server, vscode.dev and
 * the Coder browser client — an unbound port there is the same defect this story closes elsewhere.
 *
 * ⛔ NO SETTINGS SEMANTICS LIVE HERE.
 *   - The merge is `mergeSchemaSettings` / `mergeLanguageAssociations` / `staleLanguageAssociations`
 *     from `@beehexa/workflow-designer-intellisense`, which are the sibling extension's
 *     production-tested implementations MOVED, not re-derived. Each encodes a defect invisible to
 *     both test suites.
 *   - Which schema describes which documents is `associationTable.ts`, as frozen data.
 *   - Whether the YAML language service can read what was written is `checkYamlLanguageService`.
 *   There is no second merge, no second glob form and no second version comparison in this file.
 *
 * ⛔ THE SCHEMAS ARE ASSETS, NEVER IMPORTS. They are read from `context.extensionUri` through
 * `vscode.workspace.fs`, so not one schema byte enters either entry bundle — and the extension never
 * imports `@beehexa/workflow-designer-profile` for them, which is how 1.96 MB of rendering
 * frameworks reached a bundle once already.
 *
 * ⛔ URIs STAY OPAQUE. Every byte is read and written at a `vscode.Uri.joinPath`-derived URI. Never
 * `fsPath`, never a path separator, never a scheme branch.
 *
 * ⛔ AND NOTHING HERE TOUCHES THE NETWORK. No fetch, no registry URL, no `latest` specifier: the
 * schemas ship inside the VSIX and the paths written into settings are workspace-relative.
 */
import * as vscode from 'vscode';
import {
  WORKFLOW_DESIGNER_INTELLISENSE_SUBPATH,
  WORKFLOW_DESIGNER_SCHEMA_ASSOCIATIONS,
  WORKFLOW_DESIGNER_FAMILY_COVERAGE,
  checkYamlLanguageService,
  isOwnedPath,
  mergeLanguageAssociations,
  mergeSchemaSettings,
  staleLanguageAssociations,
  workflowDesignerLanguageSettings,
  workflowDesignerSchemaSettings,
  yamlLanguageServiceIsUsable,
} from '@beehexa/workflow-designer-intellisense';
import {
  DESIGNER_INTELLISENSE_CANCELLED,
  DESIGNER_INTELLISENSE_LANGUAGE_SERVICE_UNAVAILABLE,
  DESIGNER_INTELLISENSE_NO_WORKSPACE,
  DESIGNER_INTELLISENSE_WRITE_FAILED,
  WORKFLOW_DESIGNER_INTELLISENSE_COMMAND_ID,
  intellisenseCommandDiagnostic,
  type WorkflowDesignerInstalledSchema,
  type WorkflowDesignerIntellisenseResult,
} from './intellisenseCommandContracts.js';

/** Where the generated schema assets sit inside the packaged extension. */
const BUNDLED_ASSET_SUBPATH = Object.freeze(['assets', 'intellisense']);

/** The button that takes the developer to the extension rather than leaving them to search for it. */
const SHOW_EXTENSION = 'Show Extension';

/**
 * ⛔ `workbench.extensions.search`, NOT A MARKETPLACE URL.
 *
 * It opens the Extensions view already filtered to the id, inside the editor the developer is in. A
 * Marketplace link sends them to a browser, and a `.vsix`-only environment — which is most of the
 * remote and air-gapped installs this extension targets — has no Marketplace to send them to. The
 * sibling extension learned this at `src/extension.shared.ts:60-110`.
 */
const SEARCH_COMMAND = 'workbench.extensions.search';

/**
 * The slice of `vscode.window` this command uses, declared structurally so the factory is
 * constructible against the real namespace and against a double without either being cast.
 */
export interface WorkflowDesignerIntellisenseWindowHost {
  showWarningMessage(message: string, ...items: readonly string[]): Thenable<string | undefined>;
  showQuickPick(
    items: readonly string[],
    options: Readonly<{ placeHolder: string }>,
  ): Thenable<string | undefined>;
}

/** The slice of `vscode.extensions` the dependency check needs — one version lookup. */
export interface WorkflowDesignerIntellisenseExtensionHost {
  getExtension(id: string): { readonly packageJSON?: { readonly version?: string } } | undefined;
}

export interface WorkflowDesignerIntellisenseCommandOptions {
  /** `context.extensionUri` — the only place the bundled schema assets are read from. */
  readonly extensionUri: vscode.Uri;
  readonly window?: WorkflowDesignerIntellisenseWindowHost;
  readonly extensions?: WorkflowDesignerIntellisenseExtensionHost;
}

export interface WorkflowDesignerIntellisenseCommands {
  installIntellisensePack(): Promise<WorkflowDesignerIntellisenseResult>;
}

const refuse = (
  status: 'no-workspace' | 'cancelled',
  code: typeof DESIGNER_INTELLISENSE_NO_WORKSPACE | typeof DESIGNER_INTELLISENSE_CANCELLED,
): WorkflowDesignerIntellisenseResult =>
  Object.freeze({
    command: WORKFLOW_DESIGNER_INTELLISENSE_COMMAND_ID,
    status,
    active: false as const,
    diagnostics: Object.freeze([intellisenseCommandDiagnostic(code)]),
  });

export function createWorkflowDesignerIntellisenseCommands(
  options: WorkflowDesignerIntellisenseCommandOptions,
): WorkflowDesignerIntellisenseCommands {
  const windowHost = options.window ?? vscode.window;
  const extensionHost = options.extensions ?? vscode.extensions;

  /**
   * The install already running, if any.
   *
   * ⛔ ONE WRITE PER INVOCATION PAIR. The Command Palette stays reachable while the command runs, so
   * it can be entered twice; two overlapping runs would interleave `update()` calls over one
   * `yaml.schemas` value and the second would be planned against a value the first had already
   * replaced. The second caller is COALESCED onto the first — it gets the same promise and the same
   * answer — rather than refused, because "already running" is not an outcome a developer asked for.
   */
  let inFlight: Promise<WorkflowDesignerIntellisenseResult> | undefined;

  const install = async (): Promise<WorkflowDesignerIntellisenseResult> => {
    const folders = vscode.workspace.workspaceFolders ?? [];
    // ⛔ REFUSE RATHER THAN GUESS A LOCATION. A home- or temp-directory fallback would "succeed"
    // while installing somewhere the developer will never look — worse than saying no, because the
    // failure surfaces later as IntelliSense that mysteriously does not work.
    if (folders.length === 0) return refuse('no-workspace', DESIGNER_INTELLISENSE_NO_WORKSPACE);

    let folder = folders[0]!;
    if (folders.length > 1) {
      /**
       * ⛔ THE PICK IS RESOLVED BY POSITION, NEVER BY DISPLAY NAME.
       *
       * `WorkspaceFolder.name` is a basename, and a multi-root workspace holding `frontend/api` and
       * `backend/api` presents TWO entries reading `api`. Matching the answer back with
       * `folders.find(c => c.name === chosen)` returns the FIRST of them whichever the developer
       * clicked, so the pack installs into the wrong root — and reports success, with a
       * folder-name-prefixed schema path that resolves nowhere.
       *
       * Duplicated basenames are disambiguated with the folder's own display URI, which is what
       * makes the two entries distinguishable to the developer as well as to this code.
       */
      const seen = new Map<string, number>();
      for (const candidate of folders) seen.set(candidate.name, (seen.get(candidate.name) ?? 0) + 1);
      const labels = folders.map((candidate) =>
        ((seen.get(candidate.name) ?? 0) > 1
          ? `${candidate.name} — ${candidate.uri.toString(true)}`
          : candidate.name));
      const chosen = await windowHost.showQuickPick(
        labels,
        { placeHolder: 'Install the Workflow Designer IntelliSense pack into which folder?' },
      );
      if (chosen === undefined) return refuse('cancelled', DESIGNER_INTELLISENSE_CANCELLED);
      const at = labels.indexOf(chosen);
      if (at < 0) return refuse('cancelled', DESIGNER_INTELLISENSE_CANCELLED);
      folder = folders[at]!;
    }

    /**
     * ⛔ THE FOLDER-NAME PREFIX IS NOT COSMETIC. In a multi-root workspace
     * `ConfigurationTarget.Workspace` writes to the `.code-workspace` file, and
     * `yaml-language-server` resolves a relative schema path against the FIRST folder unless the
     * path begins with a folder name. A bare subpath would therefore resolve into the wrong folder
     * and report "unable to load schema" on every file.
     */
    const prefix = folders.length > 1 ? `${folder.name}/` : '';
    const subpath = `${prefix}${WORKFLOW_DESIGNER_INTELLISENSE_SUBPATH}`;
    const owned = workflowDesignerSchemaSettings(subpath);
    const languageSettings = workflowDesignerLanguageSettings();

    const installedSchemas: WorkflowDesignerInstalledSchema[] = [];
    let staleLanguage: readonly string[] = [];
    let removed: readonly string[] = [];
    try {
      const destination = vscode.Uri.joinPath(
        folder.uri,
        ...WORKFLOW_DESIGNER_INTELLISENSE_SUBPATH.split('/'),
      );
      await vscode.workspace.fs.createDirectory(destination);
      for (const entry of WORKFLOW_DESIGNER_SCHEMA_ASSOCIATIONS) {
        const bundled = vscode.Uri.joinPath(
          options.extensionUri,
          ...BUNDLED_ASSET_SUBPATH,
          entry.file,
        );
        // Copied BYTE FOR BYTE. The pack never re-serialises a schema: the file in the workspace is
        // the generated artefact, so `--check` in the build gate still describes what a developer has.
        await vscode.workspace.fs.writeFile(
          vscode.Uri.joinPath(destination, entry.file),
          await vscode.workspace.fs.readFile(bundled),
        );
        installedSchemas.push(
          Object.freeze({
            path: `${subpath}/${entry.file}`,
            globs: entry.globs,
            describes: entry.describes,
          }),
        );
      }

      /**
       * ⛔ THE WORKSPACE LAYER ONLY. `get()` returns the EFFECTIVE value — Default ⊕ User ⊕
       * Workspace ⊕ Folder — and writing that back at workspace scope would materialise the
       * developer's GLOBAL associations (often machine-specific absolute paths) into a file that is
       * usually committed, and freeze them against later edits to their user settings.
       */
      const yamlConfig = vscode.workspace.getConfiguration('yaml', folder.uri);
      const existingSchemas = yamlConfig.inspect<Record<string, unknown>>('schemas')?.workspaceValue;
      removed = Object.freeze(
        Object.keys(existingSchemas ?? {}).filter(
          (key) => isOwnedPath(key, subpath) && owned[key] === undefined,
        ),
      );
      await yamlConfig.update(
        'schemas',
        mergeSchemaSettings(existingSchemas, subpath, owned),
        vscode.ConfigurationTarget.Workspace,
      );

      /**
       * ⛔ AND THE LANGUAGE ASSERTION, WITHOUT WHICH ALL OF THE ABOVE IS SILENTLY INERT.
       *
       * VS Code resolves a document's LANGUAGE before any schema is consulted, and `yaml.schemas`
       * binds only to `yaml` documents. The Kubernetes extension registers `**` + `/templates/**` +
       * `/*.yaml` as the `helm` language, so a workspace with a `templates/` folder opens every file
       * as `helm`: schemas installed, globs matching, and not one description shown.
       */
      const filesConfig = vscode.workspace.getConfiguration('files', folder.uri);
      const existingAssociations =
        filesConfig.inspect<Record<string, unknown>>('associations')?.workspaceValue;
      // NAMED, NOT REMOVED — the shape is not proof of ownership. A developer facing the same Helm
      // collision writes exactly this entry by hand, for a folder that is theirs and not ours.
      staleLanguage = Object.freeze(
        staleLanguageAssociations(existingAssociations, languageSettings),
      );
      await filesConfig.update(
        'associations',
        mergeLanguageAssociations(existingAssociations, languageSettings),
        vscode.ConfigurationTarget.Workspace,
      );
    } catch (error) {
      return Object.freeze({
        command: WORKFLOW_DESIGNER_INTELLISENSE_COMMAND_ID,
        status: 'failed' as const,
        active: false as const,
        // VERBATIM. A re-worded refusal is a guess about a host this code cannot see.
        reason: error instanceof Error ? error.message : String(error),
        diagnostics: Object.freeze([
          intellisenseCommandDiagnostic(DESIGNER_INTELLISENSE_WRITE_FAILED),
        ]),
      });
    }

    const dependency = checkYamlLanguageService(
      extensionHost.getExtension('redhat.vscode-yaml')?.packageJSON?.version,
    );
    const active = yamlLanguageServiceIsUsable(dependency);
    if (!active) {
      // A WARNING, not an error: the install succeeded. But it must be visible, because what it
      // describes is otherwise silent — an empty hover looks like a bug in the schemas.
      void Promise.resolve(
        windowHost.showWarningMessage(dependency.message, SHOW_EXTENSION),
      ).then((choice) => {
        if (choice === SHOW_EXTENSION) {
          return vscode.commands.executeCommand(SEARCH_COMMAND, `@id:${dependency.id}`);
        }
        return undefined;
      }, () => undefined);
    }

    return Object.freeze({
      command: WORKFLOW_DESIGNER_INTELLISENSE_COMMAND_ID,
      status: 'installed' as const,
      active,
      folder: folder.uri.toString(true),
      schemas: Object.freeze(installedSchemas),
      languageAssociations: Object.freeze(Object.keys(languageSettings)),
      removedSchemaPaths: removed,
      staleLanguageAssociations: staleLanguage,
      // Said out loud rather than left to be inferred from an install that reported success:
      // all eight of AC-1's families, and where each one is schema-backed.
      familyCoverage: WORKFLOW_DESIGNER_FAMILY_COVERAGE,
      dependency,
      diagnostics: active
        ? Object.freeze([])
        : Object.freeze([
            intellisenseCommandDiagnostic(DESIGNER_INTELLISENSE_LANGUAGE_SERVICE_UNAVAILABLE),
          ]),
    });
  };

  return {
    installIntellisensePack: () => {
      if (inFlight !== undefined) return inFlight;
      const run = install().finally(() => {
        inFlight = undefined;
      });
      inFlight = run;
      return run;
    },
  };
}

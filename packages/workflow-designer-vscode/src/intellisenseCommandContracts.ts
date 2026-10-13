/**
 * Story 4.5 — the frozen IntelliSense-pack command vocabulary.
 *
 * ⚠️ Builtin-free AND `vscode`-free by contract, exactly like `profileCommandContracts.ts`: this
 * module is re-exported from `src/index.ts`, imported by `src/intellisenseCommands.ts` and reached
 * from `extension.browser.ts`, so `scripts/check-web-bundle.mjs` and `test/webHostPurity.spec.ts`
 * both scan it — with NO exemption in either.
 *
 * ⛔ THE CODES HERE ARE EXTENSION-LOCAL ON PURPOSE and must not be added to
 * `packages/workflow-designer-model/src/designerDiagnosticCatalog.ts`. "No folder is open in this
 * window", "the folder picker was dismissed", "the editor refused the settings write" and "no YAML
 * language service is installed" are host-operational facts about a COMMAND INVOCATION, not
 * profile-authoring facts, so none of them has a documentation topic to be claimed by — which is
 * the rule `workflow-designer-docs`'s `canonicalGuidelines.spec.ts` enforces over the catalog.
 */
import { DESIGNER_DIAGNOSTIC_SCHEMA_VERSION } from '@beehexa/workflow-designer-profile/internal/release-identity';
import type { DesignerDiagnostic } from '@beehexa/workflow-designer-core';
import type { YamlLanguageServiceStatus } from '@beehexa/workflow-designer-intellisense';
import type { WorkflowDesignerCommandId } from './contracts.js';

/** No folder is open in this window, so there is nowhere to install the pack. */
export const DESIGNER_INTELLISENSE_NO_WORKSPACE =
  'DESIGNER_INTELLISENSE_NO_WORKSPACE' as const;
/** A multi-root workspace offered a choice and the picker was dismissed, so nothing was written. */
export const DESIGNER_INTELLISENSE_CANCELLED =
  'DESIGNER_INTELLISENSE_CANCELLED' as const;
/**
 * The editor refused a write — a read-only filesystem, an untrusted workspace, a virtual host.
 *
 * ⛔ REPORTED, NEVER SWALLOWED. A partial install that claimed success is worse than a refusal: the
 * failure would surface later as IntelliSense that mysteriously does not work, and be filed as a
 * defect in the schemas rather than as an environment limit.
 */
export const DESIGNER_INTELLISENSE_WRITE_FAILED =
  'DESIGNER_INTELLISENSE_WRITE_FAILED' as const;
/**
 * `yaml.schemas` was written, and nothing in this editor reads it.
 *
 * `yaml.schemas` is `redhat.vscode-yaml`'s setting, not VS Code's. Absent or too old, the entries
 * sit there correct and inert. The install still happened — which is why this is carried BESIDE an
 * `installed` result rather than instead of one — but claiming completion, hover and diagnostics
 * are available would be a claim no component in the editor can honour.
 */
export const DESIGNER_INTELLISENSE_LANGUAGE_SERVICE_UNAVAILABLE =
  'DESIGNER_INTELLISENSE_LANGUAGE_SERVICE_UNAVAILABLE' as const;

export const WORKFLOW_DESIGNER_INTELLISENSE_DIAGNOSTIC_CODES = Object.freeze([
  DESIGNER_INTELLISENSE_NO_WORKSPACE,
  DESIGNER_INTELLISENSE_CANCELLED,
  DESIGNER_INTELLISENSE_WRITE_FAILED,
  DESIGNER_INTELLISENSE_LANGUAGE_SERVICE_UNAVAILABLE,
] as const);

export type WorkflowDesignerIntellisenseCode =
  typeof WORKFLOW_DESIGNER_INTELLISENSE_DIAGNOSTIC_CODES[number];

/**
 * ⛔ ONE FIXED SENTENCE PER CODE, interpolating nothing — the `profileCommandContracts.ts` rule.
 *
 * A safe message is what reaches a log. A workspace name, a URI or an exception message would name
 * a machine or a path; a `vscode-remote://ssh-remote+box/...` root names a host.
 */
export const WORKFLOW_DESIGNER_INTELLISENSE_EXPLANATIONS: Readonly<
  Record<WorkflowDesignerIntellisenseCode, string>
> = Object.freeze({
  [DESIGNER_INTELLISENSE_NO_WORKSPACE]:
    'Open the folder that holds your Workflow Designer profile and run this command again.',
  [DESIGNER_INTELLISENSE_CANCELLED]:
    'No folder was chosen, so nothing was written.',
  [DESIGNER_INTELLISENSE_WRITE_FAILED]:
    'This workspace could not be written to, so the IntelliSense pack was not installed.',
  [DESIGNER_INTELLISENSE_LANGUAGE_SERVICE_UNAVAILABLE]:
    'The schemas are installed, but no YAML language service is available to read them.',
});

/**
 * ⛔ AN EXHAUSTIVE RECORD, NOT A CHAIN OF `if`s — the discipline Story 4.4 enforces, for the same
 * reason: keyed by the code UNION, a fifth code added later is a type error at the point it is
 * added rather than a silently wrong user-facing resolution inherited from an unguarded `else`.
 */
const RESOLUTIONS: Readonly<Record<WorkflowDesignerIntellisenseCode, string>> = Object.freeze({
  [DESIGNER_INTELLISENSE_NO_WORKSPACE]: 'open-a-workspace-folder',
  [DESIGNER_INTELLISENSE_CANCELLED]: 'run-the-command-again',
  [DESIGNER_INTELLISENSE_WRITE_FAILED]: 'use-a-writable-trusted-workspace',
  [DESIGNER_INTELLISENSE_LANGUAGE_SERVICE_UNAVAILABLE]: 'install-the-yaml-language-service',
});

/** Built exactly like `profileCommandDiagnostic`, down to the `id` derivation. */
export const intellisenseCommandDiagnostic = (
  code: WorkflowDesignerIntellisenseCode,
): DesignerDiagnostic => {
  const safeDetails = Object.freeze({ adapter: 'workspace-fs', action: RESOLUTIONS[code] });
  const sourcePath = Object.freeze(['$']);
  return Object.freeze({
    schemaVersion: DESIGNER_DIAGNOSTIC_SCHEMA_VERSION,
    id: `designer:intellisense-command:${JSON.stringify([code, sourcePath, safeDetails])}`,
    code,
    severity: 'warning' as const,
    phase: 'compatibility' as const,
    workflowPath: Object.freeze([]),
    sourcePath,
    safeMessage: WORKFLOW_DESIGNER_INTELLISENSE_EXPLANATIONS[code],
    safeDetails,
  }) as DesignerDiagnostic;
};

/** The one frozen Story 4.1 command id this story binds a port for. */
export const WORKFLOW_DESIGNER_INTELLISENSE_COMMAND_ID =
  'beehexa.workflowDesigner.installIntellisensePack' as const;

/**
 * ⛔ A COMPILE-TIME PROOF, NOT A COMMENT. A typo here fails the build instead of shipping a command
 * that is registered under one name and bound under another.
 */
const _assertIntellisenseCommandId: WorkflowDesignerCommandId =
  WORKFLOW_DESIGNER_INTELLISENSE_COMMAND_ID;
void _assertIntellisenseCommandId;

/** One `yaml.schemas` entry, as installed. */
export type WorkflowDesignerInstalledSchema = Readonly<{
  /** Workspace-relative path the language server resolves, folder-name-prefixed in a multi-root workspace. */
  path: string;
  globs: readonly string[];
  describes: string;
}>;

export type WorkflowDesignerIntellisenseResult =
  | Readonly<{
      command: typeof WORKFLOW_DESIGNER_INTELLISENSE_COMMAND_ID;
      status: 'installed';
      /**
       * ⛔ TRUE ONLY WHEN A YAML LANGUAGE SERVICE CAN ACTUALLY READ WHAT WAS WRITTEN.
       *
       * Separate from `status` because the two facts are separate: the pack installed, and whether
       * anything in this editor acts on it. Collapsing them would force a choice between reporting
       * a failure that did not happen and a capability that is not there.
       */
      active: boolean;
      /** The folder the pack was installed into, as a display-form URI. */
      folder: string;
      schemas: readonly WorkflowDesignerInstalledSchema[];
      /** `files.associations` globs this run asserted as `yaml`. */
      languageAssociations: readonly string[];
      /** Owned `yaml.schemas` keys removed because no current schema bears them. */
      removedSchemaPaths: readonly string[];
      /** Language entries that look like ours but match no current glob — NAMED, never deleted. */
      staleLanguageAssociations: readonly string[];
      /**
       * AC-1's eight families and where each is schema-backed: two are documents this pack
       * associates, five are sections of `designer.yaml` the profile association already covers,
       * and `template` is absent from the contract. Reported so "no completion here" is
       * answerable without reading the table.
       */
      familyCoverage: readonly Readonly<{ family: string; coverage: string; via: string }>[];
      dependency: YamlLanguageServiceStatus;
      diagnostics: readonly DesignerDiagnostic[];
    }>
  | Readonly<{
      command: typeof WORKFLOW_DESIGNER_INTELLISENSE_COMMAND_ID;
      status: 'no-workspace' | 'cancelled';
      active: false;
      diagnostics: readonly DesignerDiagnostic[];
    }>
  | Readonly<{
      command: typeof WORKFLOW_DESIGNER_INTELLISENSE_COMMAND_ID;
      status: 'failed';
      active: false;
      /** The editor's own refusal, surfaced verbatim — never re-worded into a guess. */
      reason: string;
      diagnostics: readonly DesignerDiagnostic[];
    }>;

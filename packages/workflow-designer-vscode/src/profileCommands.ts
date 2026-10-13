/**
 * Story 4.4 — the four profile-lifecycle capability ports.
 *
 * ⚠️ BUILTIN-FREE BY CONTRACT. `extension.browser.ts` binds these ports, so a single `node:*` import
 * here fails `scripts/check-web-bundle.mjs` by name and `test/webHostPurity.spec.ts` beside it.
 * There is no exemption to add and none may be added: the frozen `when` clause in `contracts.ts`
 * makes all four commands visible in a browser client, so an unbound port there is the same defect
 * this story closes on the desktop.
 *
 * ⛔ PROFILE SEMANTICS REMAIN WITH THE PROFILE OWNER.
 *   - Validation is `prepareDesignerProfileYamlImport`; sample document parsing uses that owner's
 *     shared bounded `prepareDesignerYamlDocumentImport`. Profile diagnostics are returned verbatim;
 *     sample projection refusals retain the exact member path and parser or shape reason.
 *   - Bundle exchange is Story 2.9's `createProfileSampleBundleExchangeSession` and nothing else.
 *   - Conflict resolution is Story 2.8's `ProfileFolderResolutionAction` union and the session-issued
 *     `confirmation`. Cancel is the ABSENCE of a `resolve` call — `cancel` is not in that union and
 *     must not be added to it.
 *
 * ⛔ URIs STAY OPAQUE. Every byte is read and written through `vscode.workspace.fs` at a
 * `vscode.Uri.joinPath`-derived URI. Never `fsPath`, never a path separator, never a scheme branch,
 * never a string round-trip for IO.
 */
import * as vscode from 'vscode';
import {
  exportDesignerProfileYaml,
  prepareDesignerProfileYamlImport,
  prepareDesignerYamlDocumentImport,
  type DesignerDiagnostic,
} from '@beehexa/workflow-designer-core';
import {
  createProfileSampleBundleExchangeSession,
  isSafeSampleId,
  type LoadedProfileFolderWorkspace,
  type ProfileFolderAtomicSaveSession,
  type ProfileFolderAtomicSaveView,
  type ProfileFolderResolutionAction,
  type ProfileFolderWorkspaceStatus,
  type ProfileSampleBundleExportPreview,
  type ProfileSampleBundleKind,
  type ProfileSampleBundleSample,
  type ProfileSampleBundleState,
  type ProfileFolderWorkspaceFile,
} from '@beehexa/workflow-designer-playground/profileFolderSession';
import { canonicalJsonBytes, createWorkflowDesignerBundleCodec } from '@beehexa/workflow-designer-playground/profileFolderSession';
import {
  DESIGNER_PROFILE_COMMAND_CANCELLED,
  DESIGNER_PROFILE_COMMAND_NO_SESSION,
  DESIGNER_PROFILE_COMMAND_NO_TARGET,
  DESIGNER_PROFILE_COMMAND_STATE_UNAVAILABLE,
  profileCommandDiagnostic,
  type WorkflowDesignerProfileCommandCode,
  type WorkflowDesignerProfileCommandId,
  type WorkflowDesignerProfileCommandResult,
} from './profileCommandContracts.js';
// ⛔ IMPORTED, NEVER RE-DECLARED. `playgroundApp/index.ts` reads the pushed snapshot with exactly
// these names; see the docblock in `profileFolderMembers.ts`.
import {
  WORKFLOW_DESIGNER_PROFILE_MEMBER as PROFILE_MEMBER,
  WORKFLOW_DESIGNER_SAMPLE_PREFIX as SAMPLE_PREFIX,
  WORKFLOW_DESIGNER_SAMPLE_SUFFIX as SAMPLE_SUFFIX,
} from './profileFolderMembers.js';
import type { WorkflowDesignerProfileFolderResult } from './profileFolderBridgeContracts.js';

type Uri = vscode.Uri;

const NO_ACTIONS: readonly ProfileFolderResolutionAction[] = Object.freeze([]);

/**
 * The slice of `vscode.window` the conflict prompt uses, declared structurally so the factory is
 * constructible against the real namespace and against a double without either being cast.
 */
export interface WorkflowDesignerProfileCommandWindowHost {
  showWarningMessage(
    message: string,
    options: Readonly<{ modal: boolean }>,
    ...items: readonly string[]
  ): Thenable<string | undefined>;
  /**
   * The two native file dialogs.
   *
   * ⚠️ AVAILABLE IN EVERY HOST THIS EXTENSION RUNS IN, INCLUDING THE BROWSER — verified against the
   * `vscode-web` build the web smoke serves rather than assumed: its extension-host worker exposes
   * `showOpenDialog`/`showSaveDialog` and the web workbench implements `$showOpenDialog` /
   * `$showSaveDialog` over `IFileDialogService`, which in a browser is the quick-input file dialog
   * walking `workspace.fs`. They are `vscode.window` members like `showWarningMessage`, so neither
   * adds an import, a builtin or a bundle entry point — `check-web-bundle` and `webHostPurity` see
   * no new edge at all.
   */
  showOpenDialog(
    options: Readonly<{
      canSelectMany: boolean;
      canSelectFiles: boolean;
      canSelectFolders: boolean;
      openLabel: string;
      title: string;
      filters: Readonly<Record<string, readonly string[]>>;
      defaultUri?: Uri;
    }>,
  ): Thenable<readonly Uri[] | undefined>;
  showSaveDialog(
    options: Readonly<{
      saveLabel: string;
      title: string;
      filters: Readonly<Record<string, readonly string[]>>;
      defaultUri?: Uri;
    }>,
  ): Thenable<Uri | undefined>;
}

/** The Story 4.3 bridge, narrowed to the one accessor these commands need. */
export interface WorkflowDesignerProfileCommandFolderHost {
  current(): WorkflowDesignerProfileFolderResult | undefined;
}

export interface WorkflowDesignerProfileCommands {
  readonly validateProfile: (target?: unknown) => Promise<WorkflowDesignerProfileCommandResult>;
  readonly importProfile: (source?: unknown) => Promise<WorkflowDesignerProfileCommandResult>;
  readonly exportProfile: (input?: unknown) => Promise<WorkflowDesignerProfileCommandResult>;
  readonly reloadProfile: () => Promise<WorkflowDesignerProfileCommandResult>;
}

/**
 * ⛔ KEYED BY THE ACTION UNION, so a fifth Story 2.8 action becomes a type error here rather than a
 * silently missing button — the same discipline `RESOLUTIONS` in `profileFolderBridgeContracts.ts`
 * enforces for diagnostics. The prompt is a PROJECTION of `view.actions`, never a fixed pair: a
 * `recovery` view offers `reload`/`recover`/`discard` and must not be shown an `Overwrite` button
 * its own session would reject.
 */
const ACTION_LABELS: Readonly<Record<ProfileFolderResolutionAction, string>> = Object.freeze({
  reload: 'Reload',
  recover: 'Recover',
  discard: 'Discard',
  overwrite: 'Overwrite',
});

/**
 * ⛔ TOTAL OVER THE STATUS UNION, and deliberately so even though `needsResolution` admits only
 * `conflict` and `recovery` today.
 *
 * It is indexed by `view.status`, whose TYPE is the whole union, so a partial record would need a
 * lookup with a fallback string — which is exactly the unguarded-`else` shape Story 4.3's review
 * removed from `profileFolderBridgeContracts.ts`: the fallback ships as the user-facing sentence for
 * whatever status arrives next, silently. `ACTION_LABELS` is total for a stronger reason still —
 * `recover` and `discard` are LIVE, because a `recovery` view offers exactly those two beside
 * `reload`. Every sentence is fixed; see the contracts module on why none interpolates.
 */
const CONFLICT_PROMPTS: Readonly<Record<ProfileFolderWorkspaceStatus, string>> = Object.freeze({
  dirty: 'This profile folder has unsaved changes. Choose how to continue.',
  'externally-changed':
    'This profile folder changed outside the editor since it was opened. Choose how to continue.',
  conflict:
    'This profile folder changed outside the editor, so this change cannot be published safely. Choose how to continue.',
  staging: 'A previous save of this profile folder is still being published. Choose how to continue.',
  recovery:
    'An earlier save of this profile folder was interrupted and needs an explicit decision. Choose how to continue.',
  saved: 'This profile folder needs a decision before it can be changed. Choose how to continue.',
});

const EXPORT_ANYWAY = 'Export Anyway';

/**
 * The file dialogs — the Command Palette's only way to give these two commands a file.
 *
 * ⛔ REVISITED ON PURPOSE (2026-10-03). Story 4.4 shipped with an explicit "no file picker"
 * boundary, taken because `showOpenDialog`/`showSaveDialog` were absent from the test stub and
 * deferred to the packaging story. The consequence was that `importProfile` — visible in the palette
 * in EVERY host, because the `when` clause in the frozen contract is a capability rather than a
 * selection — answered `NO_TARGET` for every palette user, with no next step. The stub now models
 * both dialogs and the boundary is closed; see the 4.4 artifact's Boundaries section.
 *
 * ⛔ THE PICKER IS THE NO-ARGUMENT PATH ONLY. An explicit argument — a URI from an explorer context
 * menu, or an export request object from another extension — takes exactly the path it took before,
 * including the refusal for a target that is present but not a URI. A programmatic caller must never
 * be shown a modal it did not ask for.
 *
 * Both extensions are offered because a bundle's bytes are canonical JSON — a strict subset of YAML
 * 1.2 — and this host already writes them into `.yaml` folder members, so a bundle saved under
 * either name is one this codec reads.
 */
const BUNDLE_FILTERS: Readonly<Record<string, readonly string[]>> = Object.freeze({
  'Workflow Designer profile bundle': Object.freeze(['json', 'yaml', 'yml']),
  'All files': Object.freeze(['*']),
});

/** A sane export default, joined onto the open folder so the dialog starts where the profile is. */
const EXPORT_FILE_NAME = 'profile-bundle.json';

const IMPORT_DIALOG_TITLE = 'Import Profile Bundle';
const IMPORT_DIALOG_LABEL = 'Import';
const EXPORT_DIALOG_TITLE = 'Export Profile Bundle';
const EXPORT_DIALOG_LABEL = 'Export';

/**
 * ⛔ A DISMISSED DIALOG IS `cancelled`, NEVER `NO_TARGET`.
 *
 * They are different facts and they carry different resolutions: `NO_TARGET` says "supply a target
 * or open a folder" (`open-profile-folder`), while a cancellation says the user chose to stop and
 * the answer is `run-the-command-again`. Reporting a dismissal as a refusal is what made "Import
 * Profile" look broken from the palette; reporting it as success would be worse.
 */
type PickedTarget = Readonly<{ kind: 'picked'; uri: Uri }> | Readonly<{ kind: 'cancelled' }>;

const CANCELLED_PICK: PickedTarget = Object.freeze({ kind: 'cancelled' as const });

/**
 * The states a write must not walk past without asking.
 *
 * `externally-changed` is deliberately NOT here: it carries only `['reload']`, which is not yet a
 * decision about the caller's candidate. The way to turn it into one is to let `session.save` run —
 * it inspects the published folder BEFORE it stages anything, finds the snapshot moved, and answers
 * `conflict` with `['reload','overwrite']` and a freshly minted confirmation, having written nothing.
 * That is why "no write before the prompt is answered" survives routing through `save`, and it is
 * the only path on which the prompt can honestly offer Overwrite.
 */
const needsResolution = (status: ProfileFolderWorkspaceStatus): boolean =>
  status === 'conflict' || status === 'recovery';

type PromptOutcome =
  | Readonly<{
      kind: 'resolved';
      action: ProfileFolderResolutionAction;
      view: ProfileFolderAtomicSaveView;
    }>
  | Readonly<{ kind: 'cancelled' }>
  | Readonly<{ kind: 'unavailable' }>;

type GuardedSaveOutcome =
  | Readonly<{ kind: 'settled'; published: boolean; view: ProfileFolderAtomicSaveView }>
  | Readonly<{ kind: 'cancelled' }>
  | Readonly<{ kind: 'unavailable' }>;

const CANCELLED_OUTCOME = Object.freeze({ kind: 'cancelled' as const });
const UNAVAILABLE_OUTCOME = Object.freeze({ kind: 'unavailable' as const });

const failure = (
  command: WorkflowDesignerProfileCommandId,
  code: WorkflowDesignerProfileCommandCode,
): WorkflowDesignerProfileCommandResult => Object.freeze({
  ok: false as const,
  command,
  ...(code === DESIGNER_PROFILE_COMMAND_CANCELLED ? { cancelled: true as const } : {}),
  actions: NO_ACTIONS,
  diagnostics: Object.freeze([profileCommandDiagnostic(code)]),
});

const rejected = (
  command: WorkflowDesignerProfileCommandId,
  diagnostics: readonly DesignerDiagnostic[],
): WorkflowDesignerProfileCommandResult => Object.freeze({
  ok: false as const,
  command,
  actions: NO_ACTIONS,
  diagnostics,
});

/**
 * A `vscode.Uri` recognised STRUCTURALLY.
 *
 * A command argument arrives from the palette, an explorer context menu or another extension, and
 * `instanceof` across two copies of the `vscode` module is not reliable. `scheme` and `path` are
 * read only to decide "is this a URI at all" — neither is branched on, and neither reaches IO.
 */
const asUri = (value: unknown): Uri | undefined => {
  if (value === null || typeof value !== 'object') return undefined;
  const candidate = value as Readonly<{ scheme?: unknown; path?: unknown }>;
  if (typeof candidate.scheme !== 'string' || typeof candidate.path !== 'string') return undefined;
  return value as Uri;
};

/**
 * A PLAIN `Uint8Array` copy of a loaded member's bytes.
 *
 * ⛔ NOT DECORATION. Story 2.7 hands back member bytes behind an immutability proxy, and the
 * canonical readers reach for the INTRINSIC `Uint8Array` byte length — a proxy answers nothing they
 * will accept, so `prepareDesignerProfileYamlImport` reports `DESIGNER_PROFILE_YAML_MALFORMED` for a
 * profile that is perfectly well-formed. Measured, not defensive: the export path failed exactly
 * that way before this existed. Copied by ITERATION, which a proxy does serve.
 */
const ownBytes = (bytes: Uint8Array): Uint8Array => Uint8Array.from(bytes);


const sampleIdFromMemberPath = (path: string): string | undefined => {
  if (!path.startsWith(SAMPLE_PREFIX) || !path.endsWith(SAMPLE_SUFFIX)) return undefined;
  const id = path.slice(SAMPLE_PREFIX.length, -SAMPLE_SUFFIX.length);
  return isSafeSampleId(id) ? id : undefined;
};
const isMapping = (value: unknown): value is Readonly<Record<string, unknown>> => (
  value !== null && typeof value === 'object' && !Array.isArray(value)
);


export const createWorkflowDesignerProfileCommands = (options: Readonly<{
  folder: WorkflowDesignerProfileCommandFolderHost;
  window?: WorkflowDesignerProfileCommandWindowHost;
}>): WorkflowDesignerProfileCommands => {
  const folder = options.folder;
  const window = options.window
    ?? (vscode.window as unknown as WorkflowDesignerProfileCommandWindowHost);
  const codec = createWorkflowDesignerBundleCodec();

  const readFile = async (uri: Uri): Promise<Uint8Array> => await vscode.workspace.fs.readFile(uri);
  const writeFile = async (uri: Uri, bytes: Uint8Array): Promise<void> => {
    await vscode.workspace.fs.writeFile(uri, bytes);
  };

  /** The open folder, or `undefined` when nothing usable is open. */
  const openFolder = (): WorkflowDesignerProfileFolderResult | undefined => {
    const current = folder.current();
    return current !== undefined && current.ok ? current : undefined;
  };

  /**
   * The LIVE member set, not the one the open read.
   *
   * ⛔ `result.active` IS A SNAPSHOT OF THE OPEN. The save session's own view is the authoritative
   * workspace, and the two diverge the moment anything commits — a previous import in this window,
   * a playground save, a `reload` that settled a conflict. The same decision, for the same reason,
   * as `runPublish` in `playgroundWorkspaceLink.ts`.
   *
   * ⛔ AND IT MATTERS MOST FOR THE CANDIDATE. `projectStateToCandidate` carries through every
   * member the bundle does not describe — `rules/`, `themes/`, anything else Story 2.7 loaded — and
   * `session.save` publishes the candidate as the WHOLE folder, deleting what is missing from it.
   * Built from the stale set, a member added since the open is a member silently DELETED.
   */
  const liveActive = (
    current: WorkflowDesignerProfileFolderResult,
  ): LoadedProfileFolderWorkspace =>
    (current.session?.getView().active ?? current.active) as LoadedProfileFolderWorkspace;

  /**
   * Target resolution, in the story's fixed order: an explicit URI argument, then the open folder's
   * canonical profile member, then nothing.
   *
   * ⛔ `vscode.Uri.joinPath`, never a template string and never a separator. `root` is opaque by
   * type (`{ toString(): string }`), and this is the single place it is re-widened to the `Uri` the
   * editor actually handed the bridge — for `joinPath` alone.
   */
  const resolveProfileUri = (target: unknown): Uri | undefined => {
    const explicit = asUri(target);
    if (explicit !== undefined) return explicit;
    const current = openFolder();
    if (current?.root === undefined) return undefined;
    return vscode.Uri.joinPath(current.root as Uri, PROFILE_MEMBER);
  };

  /**
   * Where a dialog starts: the open profile folder, or — with `name` — a file inside it.
   *
   * ⛔ `joinPath`, never a template string, for the reason the whole module states: a URI is opaque,
   * and `root` is re-widened to the editor's own `Uri` only to hand it back to the editor.
   * `undefined` is a legitimate answer — the host then starts the dialog wherever it would by
   * default, which is better than inventing a path.
   */
  const dialogDefaultUri = (name?: string): Uri | undefined => {
    const current = openFolder();
    if (current?.root === undefined) return undefined;
    const root = current.root as Uri;
    return name === undefined ? root : vscode.Uri.joinPath(root, name);
  };

  /**
   * ⛔ A THROWING DIALOG IS A DISMISSAL, exactly as a throwing notification is in `promptResolution`:
   * a host that could not show the dialog never got an answer, and treating "no answer" as anything
   * but a cancellation would act on a file the user never chose.
   */
  const pickImportSource = async (): Promise<PickedTarget> => {
    let chosen: readonly Uri[] | undefined;
    try {
      chosen = await window.showOpenDialog({
        canSelectMany: false,
        canSelectFiles: true,
        canSelectFolders: false,
        openLabel: IMPORT_DIALOG_LABEL,
        title: IMPORT_DIALOG_TITLE,
        filters: BUNDLE_FILTERS,
        ...(dialogDefaultUri() === undefined ? {} : { defaultUri: dialogDefaultUri() }),
      });
    } catch {
      chosen = undefined;
    }
    const first = chosen?.[0];
    const uri = asUri(first);
    return uri === undefined ? CANCELLED_PICK : Object.freeze({ kind: 'picked' as const, uri });
  };

  const pickExportTarget = async (): Promise<PickedTarget> => {
    let chosen: Uri | undefined;
    try {
      chosen = await window.showSaveDialog({
        saveLabel: EXPORT_DIALOG_LABEL,
        title: EXPORT_DIALOG_TITLE,
        filters: BUNDLE_FILTERS,
        ...(dialogDefaultUri(EXPORT_FILE_NAME) === undefined
          ? {}
          : { defaultUri: dialogDefaultUri(EXPORT_FILE_NAME) }),
      });
    } catch {
      chosen = undefined;
    }
    const uri = asUri(chosen);
    return uri === undefined ? CANCELLED_PICK : Object.freeze({ kind: 'picked' as const, uri });
  };

  /**
   * The folder → Story 2.9 exchange-state projection.
   *
   * `designer.yaml` uses canonical profile validation; samples use the same owner's bounded YAML
   * document parser. Emission stays canonical JSON (a YAML 1.2 subset). A member that cannot be
   * represented in exchange state refuses projection before any whole-folder publication.
   */
  const projectFolderState = (
    active: LoadedProfileFolderWorkspace,
  ): Readonly<{ ok: true; state: ProfileSampleBundleState }>
    | Readonly<{ ok: false; diagnostics: readonly DesignerDiagnostic[] }> => {
    const profileMember = active.files.find(file => file.path === PROFILE_MEMBER);
    if (profileMember === undefined) {
      return Object.freeze({
        ok: false as const,
        diagnostics: Object.freeze([
          profileCommandDiagnostic(DESIGNER_PROFILE_COMMAND_STATE_UNAVAILABLE),
        ]),
      });
    }
    const prepared = prepareDesignerProfileYamlImport(ownBytes(profileMember.bytes));
    if (!prepared.ok) {
      return Object.freeze({ ok: false as const, diagnostics: prepared.diagnostics });
    }
    const unavailable = (file: string, reason: string) => Object.freeze({
      ok: false as const,
      diagnostics: Object.freeze([
        profileCommandDiagnostic(DESIGNER_PROFILE_COMMAND_STATE_UNAVAILABLE, { file, reason }),
      ]),
    });
    const samples: ProfileSampleBundleSample[] = [];
    for (const file of active.files) {
      if (!file.path.startsWith(SAMPLE_PREFIX)) continue;
      const id = sampleIdFromMemberPath(file.path);
      if (id === undefined) return unavailable(file.path, 'unidentifiable-sample-member');
      const decoded = prepareDesignerYamlDocumentImport(ownBytes(file.bytes));
      if (!decoded.ok) {
        return unavailable(file.path, decoded.diagnostics.map(item => item.code).join(', '));
      }
      const parsed = decoded.value;
      if (!isMapping(parsed)) {
        return unavailable(file.path, 'sample-must-be-a-mapping');
      }
      if (parsed.id !== id) {
        return unavailable(file.path, 'sample-id-does-not-match-filename');
      }
      if (Object.keys(parsed).length !== 3 || !isMapping(parsed.workflow) || !isMapping(parsed.design)) {
        return unavailable(file.path, 'sample-requires-only-id-workflow-and-design-mappings');
      }
      samples.push({ id, workflow: parsed.workflow, design: parsed.design });
    }
    return Object.freeze({
      ok: true as const,
      state: Object.freeze({
        profile: prepared.preview.profile as unknown as Readonly<Record<string, unknown>>,
        samples: Object.freeze(samples),
      }),
    });
  };

  /**
   * The inverse projection, MERGED over the folder that is open.
   *
   * ⛔ Every member the exchange state does not describe — `rules/`, `themes/`, anything else Story
   * 2.7 loaded — is carried through untouched. `session.save` publishes the candidate as the WHOLE
   * folder and deletes what is missing from it, so a candidate built only from the bundle would
   * silently delete half the folder on every import.
   */
  const projectStateToCandidate = (
    active: LoadedProfileFolderWorkspace,
    state: ProfileSampleBundleState,
  ): readonly ProfileFolderWorkspaceFile[] => {
    const candidate: Array<Readonly<{ path: string; bytes: Uint8Array }>> = [];
    for (const file of active.files) {
      if (file.path === PROFILE_MEMBER) continue;
      // Every sample member is re-emitted from the exchange state below, so an existing one is
      // dropped here whether it survived the import or not — that is how a removed sample stops
      // being published.
      if (sampleIdFromMemberPath(file.path) !== undefined) continue;
      candidate.push(Object.freeze({ path: file.path, bytes: ownBytes(file.bytes) }));
    }
    candidate.push(Object.freeze({
      path: PROFILE_MEMBER,
      bytes: exportDesignerProfileYaml(state.profile),
    }));
    for (const sample of state.samples) {
      // ⛔ The last gate before an imported identity becomes a published path. `importProfile`
      // catches the throw and answers `DESIGNER_PROFILE_COMMAND_STATE_UNAVAILABLE`.
      if (!isSafeSampleId(sample.id)) {
        throw new TypeError('A bundle sample identity cannot be published as a folder member.');
      }
      candidate.push(Object.freeze({
        path: `${SAMPLE_PREFIX}${sample.id}${SAMPLE_SUFFIX}`,
        bytes: canonicalJsonBytes(sample),
      }));
    }
    // ⛔ The hashes are NOT computed here. `save` canonicalises the candidate and hashes every
    // member itself with the session's own digest; a hash carried in from outside would be a second
    // hasher, and the type is the only reason this cast exists.
    return candidate as unknown as readonly ProfileFolderWorkspaceFile[];
  };

  /**
   * The conflict prompt: a projection of `view.actions`, and the only UI this extension shows.
   *
   * ⛔ THREE OUTCOMES, NOT TWO. `cancelled` is DISMISSAL — `resolve` is never called at all, which
   * is why `cancel` is absent from Story 2.8's action union. `unavailable` is a state that needs a
   * resolution and offers NO action to resolve it with: reporting that as a cancellation would hide
   * an unresolvable session behind a code that says the user chose to stop.
   */
  const promptResolution = async (
    view: ProfileFolderAtomicSaveView,
    session: ProfileFolderAtomicSaveSession,
  ): Promise<PromptOutcome> => {
    const labels = view.actions.map(action => ACTION_LABELS[action]);
    if (labels.length === 0) return UNAVAILABLE_OUTCOME;
    let chosen: string | undefined;
    try {
      chosen = await window.showWarningMessage(
        CONFLICT_PROMPTS[view.status],
        Object.freeze({ modal: true }),
        ...labels,
      );
    } catch {
      // ⛔ A notification host that throws is a dismissal, never an implied consent to overwrite.
      chosen = undefined;
    }
    if (chosen === undefined) return CANCELLED_OUTCOME;
    const action = view.actions.find(candidate => ACTION_LABELS[candidate] === chosen);
    if (action === undefined) return CANCELLED_OUTCOME;
    const resolved = await session.resolve({
      action,
      // `overwrite` always carries the session-issued confirmation; the session is what decides
      // whether it is still valid, and its `_CONFIRMATION_REQUIRED` / `_INVALID` diagnostics are
      // passed through unchanged.
      ...(view.confirmation === undefined ? {} : { confirmation: view.confirmation }),
    });
    return Object.freeze({ kind: 'resolved' as const, action, view: resolved });
  };

  /**
   * Save through the Story 2.8 session, asking before anything is published.
   *
   * ⛔ `published` IS NOT `status === 'saved'`. `reload` settles a conflict and reports `saved`
   * while DISCARDING the caller's candidate, and `recover` publishes somebody else's staged one —
   * so the caller's bundle reached the folder only when the user chose `overwrite` and the session
   * then settled, or when the plain `save` succeeded without a prompt at all. Reporting `ok` off
   * the status alone told a caller their import had landed when it had been thrown away.
   *
   * ⛔ THE PRE-CHECK NEVER SAVES. A session already parked in `conflict` or `recovery` holds an
   * EARLIER attempt's candidate, and resolving it re-reads the folder — so `candidate`, projected
   * from the pre-resolution member set, is stale the moment the prompt is answered. Since
   * `session.save` publishes the candidate as the WHOLE folder, saving it would delete every member
   * the resolution just brought back. The resolved view is returned instead, unpublished, and the
   * caller re-runs the command against the folder it can now see.
   */
  const guardedSave = async (
    session: ProfileFolderAtomicSaveSession,
    candidate: readonly ProfileFolderWorkspaceFile[],
  ): Promise<GuardedSaveOutcome> => {
    const pending = session.getView();
    if (needsResolution(pending.status)) {
      const outcome = await promptResolution(pending, session);
      if (outcome.kind !== 'resolved') return outcome;
      return Object.freeze({ kind: 'settled' as const, published: false, view: outcome.view });
    }
    const view = await session.save(candidate);
    if (!needsResolution(view.status)) {
      return Object.freeze({
        kind: 'settled' as const,
        published: view.status === 'saved',
        view,
      });
    }
    const outcome = await promptResolution(view, session);
    if (outcome.kind !== 'resolved') return outcome;
    return Object.freeze({
      kind: 'settled' as const,
      published: outcome.action === 'overwrite' && outcome.view.status === 'saved',
      view: outcome.view,
    });
  };

  const fromView = (
    command: WorkflowDesignerProfileCommandId,
    view: ProfileFolderAtomicSaveView,
    ok: boolean,
    active?: ProfileSampleBundleState,
  ): WorkflowDesignerProfileCommandResult => Object.freeze({
    ok,
    command,
    status: view.status,
    actions: view.actions,
    diagnostics: view.diagnostics as readonly DesignerDiagnostic[],
    active: active ?? view.active,
  });

  const validateProfile = async (
    target?: unknown,
  ): Promise<WorkflowDesignerProfileCommandResult> => {
    const command = 'beehexa.workflowDesigner.validateProfile' as const;
    const uri = resolveProfileUri(target);
    if (uri === undefined) return failure(command, DESIGNER_PROFILE_COMMAND_NO_TARGET);
    let bytes: Uint8Array;
    try {
      bytes = await readFile(uri);
    } catch {
      return failure(command, DESIGNER_PROFILE_COMMAND_STATE_UNAVAILABLE);
    }
    // ⛔ THE SAME SYMBOL THE PLAYGROUND CALLS, and its diagnostics are the answer — not a copy, not
    // a re-wrap, not a filtered subset and NOT A RE-SORT. `profileCommandContracts.ts` says nothing
    // here re-orders a canonical diagnostic, and re-sorting would have made the differential test's
    // equality hold only while the canonical producer happened to emit `compareDesignerDiagnostics`
    // order — a coincidence the test could not tell apart from a guarantee. Ordering is the
    // producer's, and it stays the producer's.
    const result = prepareDesignerProfileYamlImport(bytes);
    const diagnostics = result.ok ? result.preview.diagnostics : result.diagnostics;
    return Object.freeze({
      ok: result.ok,
      command,
      actions: NO_ACTIONS,
      diagnostics: Object.freeze([...diagnostics]),
    });
  };

  const exportProfile = async (input?: unknown): Promise<WorkflowDesignerProfileCommandResult> => {
    const command = 'beehexa.workflowDesigner.exportProfile' as const;
    const current = openFolder();
    if (current === undefined) return failure(command, DESIGNER_PROFILE_COMMAND_NO_TARGET);
    // ⛔ "NO ARGUMENT AT ALL" IS THE PALETTE, and the ONLY invocation that opens a dialog. An
    // explicit request object with no `target` keeps today's in-memory export exactly — that is how
    // a programmatic caller asks for the bytes without a file, and how the host smokes avoid a modal.
    const pickTarget = input === undefined;
    const request = (input !== null && typeof input === 'object' && asUri(input) === undefined
      ? input
      : Object.freeze({ target: input })) as Readonly<{ kind?: unknown; target?: unknown }>;
    const kind: ProfileSampleBundleKind =
      request.kind === 'profile-only' || request.kind === 'samples-only' || request.kind === 'complete'
        ? request.kind
        : 'complete';
    const target = asUri(request.target);
    // ⛔ A caller who NAMED a target and got `ok: true` with no file on disk has been told the
    // export happened. A present-but-unusable target is a refusal, not a silent in-memory export.
    if (request.target !== undefined && target === undefined) {
      return failure(command, DESIGNER_PROFILE_COMMAND_NO_TARGET);
    }

    const projected = projectFolderState(liveActive(current));
    if (!projected.ok) return rejected(command, projected.diagnostics);

    let session;
    let preview: ProfileSampleBundleExportPreview;
    try {
      session = createProfileSampleBundleExchangeSession({ initialState: projected.state, codec });
      preview = session.previewExport(kind);
    } catch {
      return failure(command, DESIGNER_PROFILE_COMMAND_STATE_UNAVAILABLE);
    }

    let acknowledgement: Readonly<{ acknowledged: true }> | undefined;
    if (preview.findings.length > 0) {
      // ⛔ BEFORE any emission, and naming only what the session already redacted: `memberPath` and
      // `valuePath` are bundle-internal coordinates and `redactedValue` is the literal `[REDACTED]`.
      // The value itself never reaches a notification.
      const message = `This export includes ${preview.findings.length} value(s) that look like secrets: `
        + `${preview.findings.map(found => `${found.memberPath} ${found.valuePath.join('.')} ${found.redactedValue}`).join('; ')}.`;
      let chosen: string | undefined;
      try {
        chosen = await window.showWarningMessage(message, Object.freeze({ modal: true }), EXPORT_ANYWAY);
      } catch {
        chosen = undefined;
      }
      if (chosen !== EXPORT_ANYWAY) return failure(command, DESIGNER_PROFILE_COMMAND_CANCELLED);
      try {
        acknowledgement = session.acknowledgeExport(preview);
      } catch {
        return failure(command, DESIGNER_PROFILE_COMMAND_STATE_UNAVAILABLE);
      }
    }

    const emitted = session.emitExport({
      preview,
      ...(acknowledgement === undefined ? {} : { acknowledgement }),
    });
    if (!emitted.ok) return rejected(command, emitted.diagnostics);
    // ⛔ THE DIALOG COMES AFTER THE EMISSION, deliberately. The secret acknowledgement and every
    // canonical refusal are decided first, so a user is never asked where to save an export that
    // was then refused — and because nothing is written until the dialog is answered, cancelling
    // still leaves the folder and the filesystem untouched.
    let destination = target;
    if (pickTarget) {
      const picked = await pickExportTarget();
      if (picked.kind === 'cancelled') return failure(command, DESIGNER_PROFILE_COMMAND_CANCELLED);
      destination = picked.uri;
    }
    if (destination !== undefined) {
      try {
        await writeFile(destination, emitted.artifact.bytes);
      } catch {
        return failure(command, DESIGNER_PROFILE_COMMAND_STATE_UNAVAILABLE);
      }
    }
    return Object.freeze({
      ok: true as const,
      command,
      actions: NO_ACTIONS,
      diagnostics: emitted.diagnostics,
      artifact: emitted.artifact,
      active: session.getActiveState(),
    });
  };

  const importProfile = async (source?: unknown): Promise<WorkflowDesignerProfileCommandResult> => {
    const command = 'beehexa.workflowDesigner.importProfile' as const;
    const explicit = asUri(source);
    // ⛔ UNCHANGED FOR AN ARGUMENT THAT IS PRESENT BUT NOT A URI. A caller that NAMED a source and
    // got a file dialog would have its programmatic mistake answered with a modal; the refusal
    // stays, and it stays FIRST, so every argument this command ever accepted behaves as it did.
    if (explicit === undefined && source !== undefined) {
      return failure(command, DESIGNER_PROFILE_COMMAND_NO_TARGET);
    }
    const current = openFolder();
    if (current === undefined) return failure(command, DESIGNER_PROFILE_COMMAND_NO_TARGET);
    if (current.session === undefined) return failure(command, DESIGNER_PROFILE_COMMAND_NO_SESSION);
    // ⛔ THE DIALOG IS LAST AMONG THE GUARDS. A host with no open folder, or one whose folder opened
    // without a save session, cannot import at all — asking for a file first and refusing after is
    // worse than the refusal alone.
    let uri = explicit;
    if (uri === undefined) {
      const picked = await pickImportSource();
      if (picked.kind === 'cancelled') return failure(command, DESIGNER_PROFILE_COMMAND_CANCELLED);
      uri = picked.uri;
    }

    let bytes: Uint8Array;
    try {
      bytes = await readFile(uri);
    } catch {
      return failure(command, DESIGNER_PROFILE_COMMAND_STATE_UNAVAILABLE);
    }

    const projected = projectFolderState(liveActive(current));
    if (!projected.ok) return rejected(command, projected.diagnostics);

    let session;
    try {
      session = createProfileSampleBundleExchangeSession({ initialState: projected.state, codec });
    } catch {
      return failure(command, DESIGNER_PROFILE_COMMAND_STATE_UNAVAILABLE);
    }
    const prepared = session.prepareImport(bytes);
    if (!prepared.ok) return rejected(command, prepared.diagnostics);
    // ⛔ Activation here changes only this throwaway exchange session's IN-MEMORY state. Nothing
    // reaches the folder until `guardedSave`, which is where the conflict prompt lives.
    const activated = session.activateImport(prepared.preview);
    if (!activated.ok) return rejected(command, activated.diagnostics);

    let candidate: readonly ProfileFolderWorkspaceFile[];
    try {
      candidate = projectStateToCandidate(liveActive(current), activated.active);
    } catch {
      return failure(command, DESIGNER_PROFILE_COMMAND_STATE_UNAVAILABLE);
    }
    const outcome = await guardedSave(current.session, candidate);
    if (outcome.kind === 'cancelled') return failure(command, DESIGNER_PROFILE_COMMAND_CANCELLED);
    if (outcome.kind === 'unavailable') {
      return failure(command, DESIGNER_PROFILE_COMMAND_STATE_UNAVAILABLE);
    }
    // ⛔ `ok` follows PUBLICATION, not the settled status: a `reload` answers `saved` having thrown
    // this bundle away, and reporting that as a successful import is a lie the caller cannot detect.
    return fromView(
      command,
      outcome.view,
      outcome.published,
      outcome.published ? activated.active : undefined,
    );
  };

  const reloadProfile = async (): Promise<WorkflowDesignerProfileCommandResult> => {
    const command = 'beehexa.workflowDesigner.reloadProfile' as const;
    const current = openFolder();
    if (current === undefined) return failure(command, DESIGNER_PROFILE_COMMAND_NO_TARGET);
    if (current.session === undefined) return failure(command, DESIGNER_PROFILE_COMMAND_NO_SESSION);
    // ⛔ `refresh()` RE-INSPECTS and writes nothing — it is the external-change re-read, which is
    // exactly what "reload" means in Story 2.8's vocabulary.
    const view = await current.session.refresh();
    // ⛔ `ok` FOLLOWS THE STATUS, as it does on every other path. A refresh that lands in
    // `externally-changed`, `conflict` or `recovery` has found something the user must act on;
    // reporting it as success is how a stale folder gets edited over.
    return Object.freeze({
      ok: view.status === 'saved',
      command,
      status: view.status,
      actions: view.actions,
      diagnostics: view.diagnostics as readonly DesignerDiagnostic[],
      active: view.active,
    });
  };

  return Object.freeze({ validateProfile, importProfile, exportProfile, reloadProfile });
};

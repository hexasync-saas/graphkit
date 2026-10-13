/**
 * The published shapes a profile-folder save session's view can take.
 *
 * ⛔ DOCUMENTATION DATA, and it lives here for the same reason `DESIGNER_DIAGNOSTIC_CATALOG` does:
 * this package is the downward, framework-neutral owner that every documentation consumer may
 * depend on. The behaviour itself lives in `@beehexa/workflow-designer-playground`'s atomic folder
 * save session — which depends on the documentation package, so the documentation package can never
 * depend back on it. Declaring the vocabulary here is what lets the generated troubleshooting
 * reference read it from a constant rather than restating it in prose that goes stale.
 *
 * ⛔ IT IS GATED FROM BOTH ENDS. `designerProfileFolderSaveViews.spec.ts` here checks every code
 * named below is a catalogued diagnostic; the playground's `profileFolderSaveViewShapes.spec.ts`
 * checks the save session raises no diagnostic code this table does not publish. A seventeenth
 * shape added to the session therefore fails a test rather than quietly going undocumented.
 *
 * The three CLEAN views (`saved`, `staging`, and an `externally-changed` view with no diagnostic)
 * are listed too, because a reader needs to know a status is reachable without a failure. The two
 * shapes the write-permission wrapper adds on top of the session are listed last and marked.
 */
export type DesignerProfileFolderSaveStatus =
  | 'dirty'
  | 'externally-changed'
  | 'conflict'
  | 'staging'
  | 'recovery'
  | 'saved';

export type DesignerProfileFolderSaveAction =
  | 'reload'
  | 'recover'
  | 'discard'
  | 'overwrite';

export interface DesignerProfileFolderSaveViewShape {
  /** Stable, readable identity for cross-referencing from documentation. */
  readonly id: string;
  readonly status: DesignerProfileFolderSaveStatus;
  /** The diagnostic the view carries, or `null` for a view that reports no failure. */
  readonly diagnosticCode: string | null;
  /** The resolutions the view offers, in the order the session presents them. */
  readonly actions: readonly DesignerProfileFolderSaveAction[];
  /** Whether the view carries a single-use overwrite confirmation. */
  readonly carriesConfirmation: boolean;
  /** Where the shape comes from: the save session itself, or the write-permission wrapper. */
  readonly origin: 'save-session' | 'permission-wrapper';
  /** What has happened, in plain language. */
  readonly meaning: string;
  /** What the reader can do next, in plain language. */
  readonly nextStep: string;
}

const shape = (
  value: DesignerProfileFolderSaveViewShape,
): DesignerProfileFolderSaveViewShape => Object.freeze({
  ...value,
  actions: Object.freeze([...value.actions]),
});

const NONE: readonly DesignerProfileFolderSaveAction[] = Object.freeze([]);
const RELOAD: readonly DesignerProfileFolderSaveAction[] = Object.freeze(['reload']);
const CONFLICT: readonly DesignerProfileFolderSaveAction[] = Object.freeze(['reload', 'overwrite']);
const RECOVERY: readonly DesignerProfileFolderSaveAction[] =
  Object.freeze(['reload', 'recover', 'discard']);

export const DESIGNER_PROFILE_FOLDER_SAVE_VIEW_SHAPES:
readonly DesignerProfileFolderSaveViewShape[] = Object.freeze([
  shape({
    id: 'saved',
    status: 'saved',
    diagnosticCode: null,
    actions: NONE,
    carriesConfirmation: false,
    origin: 'save-session',
    meaning: 'The folder on disk matches what the designer last published. Nothing is pending.',
    nextStep: 'Keep editing; the next save starts from this state.',
  }),
  shape({
    id: 'staging',
    status: 'staging',
    diagnosticCode: null,
    actions: NONE,
    carriesConfirmation: false,
    origin: 'save-session',
    meaning: 'A save is in flight: the complete folder has been written aside but not yet published.',
    nextStep: 'Wait. The save resolves itself into one of the other views.',
  }),
  shape({
    id: 'externally-changed-clean',
    status: 'externally-changed',
    diagnosticCode: null,
    actions: RELOAD,
    carriesConfirmation: false,
    origin: 'save-session',
    meaning: 'Something else changed the folder, and you have no unsaved edit that would be lost.',
    nextStep: 'Reload to pick up the change.',
  }),
  shape({
    id: 'externally-changed-stale',
    status: 'externally-changed',
    diagnosticCode: 'DESIGNER_PROFILE_FOLDER_SNAPSHOT_STALE',
    actions: RELOAD,
    carriesConfirmation: false,
    origin: 'save-session',
    meaning: 'The folder moved on while the designer was reading it, so its view of the folder is out of date.',
    nextStep: 'Reload. There is no edit of yours at risk in this view.',
  }),
  shape({
    id: 'conflict-stale-overwritable',
    status: 'conflict',
    diagnosticCode: 'DESIGNER_PROFILE_FOLDER_SNAPSHOT_STALE',
    actions: CONFLICT,
    carriesConfirmation: true,
    origin: 'save-session',
    meaning: 'Your save would overwrite a change someone or something else published first.',
    nextStep: 'Reload to take their version, or overwrite using the confirmation this view carries.',
  }),
  shape({
    id: 'conflict-stale-recoverable',
    status: 'conflict',
    diagnosticCode: 'DESIGNER_PROFILE_FOLDER_SNAPSHOT_STALE',
    actions: RECOVERY,
    carriesConfirmation: false,
    origin: 'save-session',
    meaning: 'The folder changed underneath a save that had already been written aside and is still recoverable.',
    nextStep: 'Reload to take the published folder, recover to keep the set-aside work, or discard it.',
  }),
  shape({
    id: 'conflict-recovery-stale-recoverable',
    status: 'conflict',
    diagnosticCode: 'DESIGNER_PROFILE_FOLDER_RECOVERY_STALE',
    actions: RECOVERY,
    carriesConfirmation: false,
    origin: 'save-session',
    meaning: 'The set-aside work no longer matches the published folder, so it cannot simply be applied.',
    nextStep: 'Reload to take the published folder, recover to re-examine the set-aside work, or discard it.',
  }),
  shape({
    id: 'conflict-recovery-stale-reload-only',
    status: 'conflict',
    diagnosticCode: 'DESIGNER_PROFILE_FOLDER_RECOVERY_STALE',
    actions: RELOAD,
    carriesConfirmation: false,
    origin: 'save-session',
    meaning: 'A recovery was asked for when nothing recoverable was selected, and the folder has since moved on.',
    nextStep: 'Reload. There is nothing left to recover or discard.',
  }),
  shape({
    id: 'conflict-confirmation-required',
    status: 'conflict',
    diagnosticCode: 'DESIGNER_PROFILE_FOLDER_CONFIRMATION_REQUIRED',
    actions: CONFLICT,
    carriesConfirmation: true,
    origin: 'save-session',
    meaning: 'An overwrite was attempted without the confirmation issued for this particular conflict.',
    nextStep: 'Re-read the conflict and overwrite again, passing the confirmation this view carries.',
  }),
  shape({
    id: 'conflict-confirmation-invalid',
    status: 'conflict',
    diagnosticCode: 'DESIGNER_PROFILE_FOLDER_CONFIRMATION_INVALID',
    actions: CONFLICT,
    carriesConfirmation: true,
    origin: 'save-session',
    meaning: 'The overwrite confirmation was wrong, expired, or had already been spent once.',
    nextStep: 'Use the confirmation from the current conflict view, not one kept from earlier.',
  }),
  shape({
    id: 'conflict-confirmation-invalid-no-conflict',
    status: 'conflict',
    diagnosticCode: 'DESIGNER_PROFILE_FOLDER_CONFIRMATION_INVALID',
    actions: RELOAD,
    carriesConfirmation: false,
    origin: 'save-session',
    meaning: 'An overwrite confirmation arrived when there was no conflict left to overwrite.',
    nextStep: 'Reload. Overwrite is not offered, because nothing is in conflict.',
  }),
  shape({
    id: 'recovery-required',
    status: 'recovery',
    diagnosticCode: 'DESIGNER_PROFILE_FOLDER_RECOVERY_REQUIRED',
    actions: RECOVERY,
    carriesConfirmation: false,
    origin: 'save-session',
    meaning: 'An earlier save was written aside and then abandoned; it needs an explicit decision.',
    nextStep: 'Recover the abandoned work, discard it, or reload the published folder.',
  }),
  shape({
    id: 'recovery-stale',
    status: 'recovery',
    diagnosticCode: 'DESIGNER_PROFILE_FOLDER_RECOVERY_STALE',
    actions: RECOVERY,
    carriesConfirmation: false,
    origin: 'save-session',
    meaning: 'Abandoned work remains, and the copy that was selected no longer matches the folder.',
    nextStep: 'Recover to re-examine the remaining work, discard it, or reload.',
  }),
  shape({
    id: 'recovery-commit-failed',
    status: 'recovery',
    diagnosticCode: 'DESIGNER_PROFILE_FOLDER_COMMIT_FAILED',
    actions: RECOVERY,
    carriesConfirmation: false,
    origin: 'save-session',
    meaning: 'The set-aside folder could not be published, so the work is still held and nothing was lost.',
    nextStep: 'Recover to retry from the held copy, discard it, or reload the published folder.',
  }),
  shape({
    id: 'dirty-stage-failed',
    status: 'dirty',
    diagnosticCode: 'DESIGNER_PROFILE_FOLDER_STAGE_FAILED',
    actions: NONE,
    carriesConfirmation: false,
    origin: 'save-session',
    meaning: 'The folder could not be written aside for publication, so nothing was changed on disk.',
    nextStep: 'Save again. This failure can succeed on a retry.',
  }),
  shape({
    id: 'dirty-member-invalid',
    status: 'dirty',
    diagnosticCode: 'DESIGNER_PROFILE_FOLDER_MEMBER_INVALID',
    actions: NONE,
    carriesConfirmation: false,
    origin: 'save-session',
    meaning: 'One of the files you asked to save is not something the profile folder may contain.',
    nextStep: 'Correct the offending file. Retrying the save unchanged can never succeed.',
  }),
  shape({
    id: 'dirty-member-missing',
    status: 'dirty',
    diagnosticCode: 'DESIGNER_PROFILE_FOLDER_MEMBER_MISSING',
    actions: NONE,
    carriesConfirmation: false,
    origin: 'save-session',
    meaning: 'A file the profile folder must always contain was absent from what you asked to save.',
    nextStep: 'Add the required file. Retrying the save unchanged can never succeed.',
  }),
  shape({
    id: 'dirty-read-failed',
    status: 'dirty',
    diagnosticCode: 'DESIGNER_PROFILE_FOLDER_READ_FAILED',
    actions: NONE,
    carriesConfirmation: false,
    origin: 'save-session',
    meaning: 'One of the files you asked to save could not be read.',
    nextStep: 'Save again once the file is readable.',
  }),
  shape({
    id: 'dirty-hash-failed',
    status: 'dirty',
    diagnosticCode: 'DESIGNER_PROFILE_FOLDER_HASH_FAILED',
    actions: NONE,
    carriesConfirmation: false,
    origin: 'save-session',
    meaning: 'A file could not be fingerprinted, so the designer cannot tell whether it changed.',
    nextStep: 'Re-open the folder; this is a problem with reading it, not with your edit.',
  }),
  shape({
    id: 'dirty-write-permission-denied',
    status: 'dirty',
    diagnosticCode: 'DESIGNER_PROFILE_FOLDER_WRITE_PERMISSION_DENIED',
    actions: NONE,
    carriesConfirmation: false,
    origin: 'permission-wrapper',
    meaning: 'The browser did not grant permission to write to the folder you chose.',
    nextStep: 'Grant write permission for the folder and save again.',
  }),
  shape({
    id: 'unresolved-write-permission-denied',
    status: 'conflict',
    diagnosticCode: 'DESIGNER_PROFILE_FOLDER_WRITE_PERMISSION_DENIED',
    actions: RECOVERY,
    carriesConfirmation: false,
    origin: 'permission-wrapper',
    meaning: 'Write permission was refused while a conflict or recovery was still open, so that decision is kept.',
    nextStep: 'Grant write permission; the conflict or recovery you were resolving is still waiting.',
  }),
]);

/** The shapes that carry a diagnostic — the troubleshooting surface of the save session. */
export const DESIGNER_PROFILE_FOLDER_SAVE_CONFLICT_VIEW_SHAPES:
readonly DesignerProfileFolderSaveViewShape[] = Object.freeze(
  DESIGNER_PROFILE_FOLDER_SAVE_VIEW_SHAPES.filter(
    value => value.origin === 'save-session' && value.diagnosticCode !== null,
  ),
);

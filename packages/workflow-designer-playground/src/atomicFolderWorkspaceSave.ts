import {
  DESIGNER_DIAGNOSTIC_SCHEMA_VERSION,
  type DesignerProfileJsonValue,
} from '@beehexa/workflow-designer-core';
import type {
  LoadedProfileFolderWorkspace,
  PlaygroundBrowserDirectoryHandle,
  ProfileFolderDiagnostic,
  ProfileFolderDigest,
  ProfileFolderWorkspaceFile,
  WorkspaceSnapshot,
} from './profileFolderAdapters.js';
import { createBrowserProfileFolderAtomicPublicationPort } from './profileFolderAtomicPublicationAdapters.js';
import {
  ProfileFolderCandidateFailure,
  canonicalizeProfileFolderWorkspaceFiles,
  compareProfileFolderPaths,
  defaultProfileFolderDigest,
  profileFolderWorkspaceAtRevision,
} from './profileFolderWorkspace.js';

const EMPTY_ACTIONS: readonly ProfileFolderResolutionAction[] = Object.freeze([]);
const RELOAD_ACTION: readonly ProfileFolderResolutionAction[] = Object.freeze(['reload']);
const CONFLICT_ACTIONS: readonly ProfileFolderResolutionAction[] = Object.freeze([
  'reload',
  'overwrite',
]);
const RECOVERY_ACTIONS: readonly ProfileFolderResolutionAction[] = Object.freeze([
  'reload',
  'recover',
  'discard',
]);

let generatedSessionSequence = 0;

export type ProfileFolderWorkspaceStatus =
  | 'dirty'
  | 'externally-changed'
  | 'conflict'
  | 'staging'
  | 'recovery'
  | 'saved';

export interface ProfileFolderStagingRecord {
  readonly id: string;
  readonly expected: WorkspaceSnapshot;
  readonly candidate: LoadedProfileFolderWorkspace;
}

export interface ProfileFolderAtomicPublicationPort {
  readonly inspect: () => Promise<Readonly<{
    readonly published: LoadedProfileFolderWorkspace;
    readonly staging: readonly ProfileFolderStagingRecord[];
  }>>;
  readonly stage: (input: Readonly<{
    readonly id: string;
    readonly expected: WorkspaceSnapshot;
    readonly candidate: LoadedProfileFolderWorkspace;
  }>) => Promise<void>;
  readonly commit: (input: Readonly<{
    readonly id: string;
    readonly expected: WorkspaceSnapshot;
    readonly nextRevision: number;
  }>) => Promise<LoadedProfileFolderWorkspace>;
  readonly discard: (id: string) => Promise<void>;
}

export type ProfileFolderResolutionAction =
  | 'reload'
  | 'recover'
  | 'discard'
  | 'overwrite';

export interface ProfileFolderAtomicSaveView {
  readonly status: ProfileFolderWorkspaceStatus;
  readonly active: LoadedProfileFolderWorkspace;
  readonly diagnostics: readonly ProfileFolderDiagnostic[];
  readonly actions: readonly ProfileFolderResolutionAction[];
  readonly confirmation?: string;
}

export interface ProfileFolderAtomicSaveSession {
  readonly getView: () => ProfileFolderAtomicSaveView;
  readonly save: (
    candidate: readonly ProfileFolderWorkspaceFile[],
  ) => Promise<ProfileFolderAtomicSaveView>;
  readonly resolve: (input: Readonly<{
    readonly action: ProfileFolderResolutionAction;
    readonly confirmation?: string;
  }>) => Promise<ProfileFolderAtomicSaveView>;
  readonly refresh: () => Promise<ProfileFolderAtomicSaveView>;
  readonly dispose: () => void;
}

interface AuthoritativeInspection {
  readonly published: LoadedProfileFolderWorkspace;
  readonly staging: readonly ProfileFolderStagingRecord[];
}

interface ConflictRecord {
  readonly confirmation: string;
  readonly expectedCurrent: WorkspaceSnapshot;
  readonly candidate: LoadedProfileFolderWorkspace;
}

class SnapshotInspectionFailure extends Error {
  constructor() {
    super('profile-folder-snapshot-inspection-failed');
    this.name = 'SnapshotInspectionFailure';
  }
}

const cloneSnapshot = (snapshot: WorkspaceSnapshot): WorkspaceSnapshot => {
  const files: Record<string, Readonly<{ readonly hash: `sha256:${string}` }>> = {};
  for (const path of Object.keys(snapshot.files).sort(compareProfileFolderPaths)) {
    files[path] = Object.freeze({ hash: snapshot.files[path]!.hash });
  }
  return Object.freeze({ revision: snapshot.revision, files: Object.freeze(files) });
};

const snapshotsEqual = (left: WorkspaceSnapshot, right: WorkspaceSnapshot): boolean => {
  if (left.revision !== right.revision) return false;
  const leftPaths = Object.keys(left.files).sort(compareProfileFolderPaths);
  const rightPaths = Object.keys(right.files).sort(compareProfileFolderPaths);
  if (leftPaths.length !== rightPaths.length) return false;
  for (let index = 0; index < leftPaths.length; index += 1) {
    const path = leftPaths[index]!;
    if (path !== rightPaths[index] || left.files[path]!.hash !== right.files[path]!.hash) {
      return false;
    }
  }
  return true;
};

const nextRevisionAfter = (revision: number | null): number => {
  if (revision === null) return 1;
  if (!Number.isSafeInteger(revision) || revision < 0 || revision === Number.MAX_SAFE_INTEGER) {
    throw new SnapshotInspectionFailure();
  }
  return revision + 1;
};

const diagnostic = (
  code: string,
  safeMessage: string,
  action: string,
  details: Readonly<Record<string, DesignerProfileJsonValue>> = {},
): ProfileFolderDiagnostic => {
  const safeDetails = Object.freeze({
    adapter: 'atomic-publication',
    action,
    ...details,
  });
  const sourcePath = Object.freeze(['$']);
  return Object.freeze({
    schemaVersion: DESIGNER_DIAGNOSTIC_SCHEMA_VERSION,
    id: `designer:profile-folder:${JSON.stringify([code, sourcePath, safeDetails])}`,
    code,
    severity: 'error',
    phase: 'compatibility',
    workflowPath: Object.freeze([]),
    sourcePath,
    safeMessage,
    safeDetails,
  });
};

const staleDiagnostic = (
  expected: WorkspaceSnapshot,
  current?: WorkspaceSnapshot,
): ProfileFolderDiagnostic => diagnostic(
  'DESIGNER_PROFILE_FOLDER_SNAPSHOT_STALE',
  'The published profile folder changed before this save could be committed.',
  'reload-or-confirm-overwrite',
  {
    expectedRevision: expected.revision,
    currentRevision: current?.revision ?? null,
  },
);

const failureDiagnostic = (
  code: 'DESIGNER_PROFILE_FOLDER_STAGE_FAILED' | 'DESIGNER_PROFILE_FOLDER_COMMIT_FAILED',
): ProfileFolderDiagnostic => diagnostic(
  code,
  code === 'DESIGNER_PROFILE_FOLDER_STAGE_FAILED'
    ? 'The complete profile folder candidate could not be staged.'
    : 'The staged profile folder candidate could not be published.',
  'retry-save',
);

/**
 * ⛔ A DETERMINISTIC CANDIDATE DEFECT IS NOT A `retry-save`.
 *
 * `canonicalizeProfileFolderWorkspaceFiles` refuses a candidate for four distinct reasons, and only
 * two of them can succeed on a retry. Collapsing all four into `STAGE_FAILED`/`retry-save` told a
 * caller holding a candidate with an invalid member path — or one missing `designer.yaml` — to keep
 * re-issuing a save that can never succeed, hiding the one correction that would fix it.
 */
const candidateFailureDiagnostic = (
  kind: 'invalid' | 'missing' | 'read' | 'hash',
): ProfileFolderDiagnostic => {
  switch (kind) {
    case 'invalid':
      return diagnostic(
        'DESIGNER_PROFILE_FOLDER_MEMBER_INVALID',
        'The profile folder candidate contains an invalid workspace member.',
        'correct-invalid-profile-member',
      );
    case 'missing':
      return diagnostic(
        'DESIGNER_PROFILE_FOLDER_MEMBER_MISSING',
        'The profile folder candidate is missing a required workspace member.',
        'add-required-profile-member',
      );
    case 'read':
      return diagnostic(
        'DESIGNER_PROFILE_FOLDER_READ_FAILED',
        'A profile folder candidate member could not be read.',
        'retry-save',
      );
    case 'hash':
      return diagnostic(
        'DESIGNER_PROFILE_FOLDER_HASH_FAILED',
        'A profile folder candidate member could not be hashed.',
        'retry-folder-open',
      );
  }
};

const recoveryDiagnostic = (
  code: 'DESIGNER_PROFILE_FOLDER_RECOVERY_REQUIRED' | 'DESIGNER_PROFILE_FOLDER_RECOVERY_STALE',
): ProfileFolderDiagnostic => diagnostic(
  code,
  code === 'DESIGNER_PROFILE_FOLDER_RECOVERY_REQUIRED'
    ? 'An abandoned profile folder staging revision requires an explicit recovery decision.'
    : 'The selected staging revision no longer matches the published profile folder.',
  code === 'DESIGNER_PROFILE_FOLDER_RECOVERY_REQUIRED'
    ? 'recover-discard-or-reload'
    : 'reload-or-discard-stage',
);

const confirmationDiagnostic = (
  code: 'DESIGNER_PROFILE_FOLDER_CONFIRMATION_REQUIRED'
    | 'DESIGNER_PROFILE_FOLDER_CONFIRMATION_INVALID',
): ProfileFolderDiagnostic => diagnostic(
  code,
  code === 'DESIGNER_PROFILE_FOLDER_CONFIRMATION_REQUIRED'
    ? 'Overwrite requires the confirmation issued for the current conflict.'
    : 'The overwrite confirmation is invalid, expired, or already used.',
  'review-current-conflict',
);

const view = (
  status: ProfileFolderWorkspaceStatus,
  active: LoadedProfileFolderWorkspace,
  diagnostics: readonly ProfileFolderDiagnostic[],
  actions: readonly ProfileFolderResolutionAction[],
  confirmation?: string,
): ProfileFolderAtomicSaveView => Object.freeze({
  status,
  active,
  diagnostics: Object.freeze([...diagnostics]),
  actions,
  ...(confirmation === undefined ? {} : { confirmation }),
});

export const createProfileFolderAtomicSaveSession = async (options: Readonly<{
  readonly loaded: LoadedProfileFolderWorkspace;
  readonly publication: ProfileFolderAtomicPublicationPort;
  readonly digest?: ProfileFolderDigest;
  readonly createStageId?: () => string;
}>): Promise<ProfileFolderAtomicSaveSession> => {
  generatedSessionSequence += 1;
  const sessionIdentity = generatedSessionSequence;
  const digest = options.digest ?? defaultProfileFolderDigest();
  const createStageId = options.createStageId ?? (() => {
    const cryptoValue = globalThis.crypto;
    if (typeof cryptoValue?.randomUUID === 'function') {
      return `profile-folder-stage-${cryptoValue.randomUUID()}`;
    }
    if (typeof cryptoValue?.getRandomValues === 'function') {
      const random = cryptoValue.getRandomValues(new Uint8Array(16));
      let suffix = '';
      for (const byte of random) suffix += byte.toString(16).padStart(2, '0');
      return `profile-folder-stage-${suffix}`;
    }
    throw new Error('A collision-safe stage identity source is unavailable.');
  });
  let active = options.loaded;
  let activeSnapshot = cloneSnapshot(options.loaded.snapshot);
  let currentView = view('saved', active, Object.freeze([]), EMPTY_ACTIONS);
  let selectedRecovery: ProfileFolderStagingRecord | undefined;
  let conflict: ConflictRecord | undefined;
  let confirmationSequence = 0;
  let disposed = false;
  /**
   * ⛔ THE BASELINE THIS SESSION ABANDONED WHEN SOMETHING ELSE ADOPTED AN EXTERNAL CHANGE.
   *
   * `save()` has exactly one lost-update guard: it compares the published folder against
   * `activeSnapshot`. `reload()` REPLACES `activeSnapshot` with whatever the folder now says, so a
   * reload driven by anything other than the caller that is about to save — the playground's
   * workspace sampler adopts `externally-changed` every poll — re-bases that comparison onto the
   * external change itself, and the guard then passes over the very edit it exists to protect.
   * Recording the abandoned baseline keeps the refusal reachable: the next `save()` is answered with
   * the documented conflict (reload + overwrite + a single-use confirmation) instead of `saved`, and
   * only an EXPLICIT overwrite — or a commit that already republished the folder — clears it.
   */
  let adoptedExternalBaseline: WorkspaceSnapshot | undefined;
  /**
   * Stage ids THIS session staged. A recovery view is populated from whatever the folder's staging
   * directory holds, which includes stages abandoned by other sessions, so committing one is not
   * evidence that this session's own candidate reached the folder.
   */
  const ownStageIds = new Set<string>();

  const inspect = async (): Promise<AuthoritativeInspection> => {
    let result: Readonly<{
      readonly published: LoadedProfileFolderWorkspace;
      readonly staging: readonly ProfileFolderStagingRecord[];
    }>;
    try {
      result = await options.publication.inspect();
      const revision = result.published.snapshot.revision;
      const canonical = await canonicalizeProfileFolderWorkspaceFiles(
        result.published.files,
        digest,
        revision,
      );
      if (!snapshotsEqual(canonical.snapshot, result.published.snapshot)) {
        throw new SnapshotInspectionFailure();
      }
      if (!Array.isArray(result.staging)) throw new SnapshotInspectionFailure();
      return Object.freeze({
        published: canonical,
        staging: Object.freeze([...result.staging]),
      });
    } catch (error) {
      if (error instanceof SnapshotInspectionFailure) throw error;
      throw new SnapshotInspectionFailure();
    }
  };

  const setConflict = (
    candidate: LoadedProfileFolderWorkspace,
    expectedCurrent: WorkspaceSnapshot,
    value: ProfileFolderDiagnostic,
  ): ProfileFolderAtomicSaveView => {
    confirmationSequence += 1;
    const confirmation = `profile-folder-conflict-${sessionIdentity}-${confirmationSequence}`;
    conflict = Object.freeze({
      confirmation,
      expectedCurrent: cloneSnapshot(expectedCurrent),
      candidate,
    });
    selectedRecovery = undefined;
    currentView = view('conflict', active, [value], CONFLICT_ACTIONS, confirmation);
    return currentView;
  };

  const setUninspectableConflict = (
    candidate: LoadedProfileFolderWorkspace,
  ): ProfileFolderAtomicSaveView => {
    confirmationSequence += 1;
    const confirmation = `profile-folder-conflict-${sessionIdentity}-${confirmationSequence}`;
    conflict = Object.freeze({
      confirmation,
      expectedCurrent: cloneSnapshot(activeSnapshot),
      candidate,
    });
    // A conflict view offers neither `recover` nor `discard`, so a selection left over from an
    // earlier recovery view is unreachable state that a later resolution could still spend.
    selectedRecovery = undefined;
    currentView = view(
      'conflict',
      active,
      [staleDiagnostic(activeSnapshot)],
      CONFLICT_ACTIONS,
      confirmation,
    );
    return currentView;
  };

  const stagesInRecoveryOrder = (
    stages: readonly ProfileFolderStagingRecord[],
    preferredId?: string,
  ): readonly ProfileFolderStagingRecord[] => {
    // ⛔ STAGE IDS ARE RANDOM, SO ORDERING BY ID IS ORDERING BY COIN FLIP. With two or more
    // abandoned stages the default selection must be the newest work (the highest candidate
    // revision), not whichever UUID happens to sort first; the id only breaks exact ties.
    const ordered = [...stages].sort((left, right) => {
      const leftRevision = left.candidate.snapshot.revision ?? -1;
      const rightRevision = right.candidate.snapshot.revision ?? -1;
      if (leftRevision !== rightRevision) return rightRevision - leftRevision;
      return compareProfileFolderPaths(left.id, right.id);
    });
    if (preferredId === undefined) return ordered;
    const preferredIndex = ordered.findIndex(record => record.id === preferredId);
    if (preferredIndex <= 0) return ordered;
    const [preferred] = ordered.splice(preferredIndex, 1);
    ordered.unshift(preferred!);
    return ordered;
  };

  const stagesMatch = (
    left: ProfileFolderStagingRecord,
    right: ProfileFolderStagingRecord,
  ): boolean => (
    left.id === right.id
    && snapshotsEqual(left.expected, right.expected)
    && snapshotsEqual(left.candidate.snapshot, right.candidate.snapshot)
  );

  const showRecovery = (
    stages: readonly ProfileFolderStagingRecord[],
    value: ProfileFolderDiagnostic = recoveryDiagnostic(
      'DESIGNER_PROFILE_FOLDER_RECOVERY_REQUIRED',
    ),
    status: 'recovery' | 'conflict' = 'recovery',
    preferredId?: string,
  ): ProfileFolderAtomicSaveView => {
    const ordered = stagesInRecoveryOrder(stages, preferredId);
    selectedRecovery = ordered[0];
    conflict = undefined;
    currentView = view(status, active, [value], RECOVERY_ACTIONS);
    return currentView;
  };

  const commitStaged = async (
    id: string,
    expected: WorkspaceSnapshot,
    candidate: LoadedProfileFolderWorkspace,
  ): Promise<ProfileFolderAtomicSaveView> => {
    const ownRecord = Object.freeze({ id, expected: cloneSnapshot(expected), candidate });
    let beforeCommit: AuthoritativeInspection;
    try {
      beforeCommit = await inspect();
    } catch {
      return showRecovery(
        [ownRecord],
        staleDiagnostic(expected),
        'conflict',
        id,
      );
    }
    const currentOwnRecord = beforeCommit.staging.find(record => stagesMatch(record, ownRecord));
    if (
      !snapshotsEqual(beforeCommit.published.snapshot, expected)
      || currentOwnRecord === undefined
      || beforeCommit.staging.length !== 1
    ) {
      const stages = beforeCommit.staging.length === 0 ? [ownRecord] : beforeCommit.staging;
      return showRecovery(
        stages,
        !snapshotsEqual(beforeCommit.published.snapshot, expected)
          ? staleDiagnostic(expected, beforeCommit.published.snapshot)
          : recoveryDiagnostic('DESIGNER_PROFILE_FOLDER_RECOVERY_REQUIRED'),
        !snapshotsEqual(beforeCommit.published.snapshot, expected) ? 'conflict' : 'recovery',
        id,
      );
    }

    let nextRevision: number;
    try {
      nextRevision = nextRevisionAfter(expected.revision);
    } catch {
      return showRecovery(
        [currentOwnRecord],
        recoveryDiagnostic('DESIGNER_PROFILE_FOLDER_RECOVERY_STALE'),
        'conflict',
        id,
      );
    }
    try {
      await options.publication.commit(Object.freeze({
        id,
        expected: cloneSnapshot(expected),
        nextRevision,
      }));
    } catch {
      try {
        const afterFailure = await inspect();
        const stages = afterFailure.staging.length === 0
          ? [currentOwnRecord]
          : afterFailure.staging;
        if (!snapshotsEqual(afterFailure.published.snapshot, expected)) {
          return showRecovery(
            stages,
            staleDiagnostic(expected, afterFailure.published.snapshot),
            'conflict',
            id,
          );
        }
        return showRecovery(
          stages,
          failureDiagnostic('DESIGNER_PROFILE_FOLDER_COMMIT_FAILED'),
          'recovery',
          id,
        );
      } catch {
        return showRecovery(
          [currentOwnRecord],
          failureDiagnostic('DESIGNER_PROFILE_FOLDER_COMMIT_FAILED'),
          'recovery',
          id,
        );
      }
    }
    active = candidate;
    activeSnapshot = cloneSnapshot(candidate.snapshot);
    conflict = undefined;
    selectedRecovery = undefined;
    ownStageIds.delete(id);
    adoptedExternalBaseline = undefined;
    currentView = view('saved', active, Object.freeze([]), EMPTY_ACTIONS);
    return currentView;
  };

  const stageAndCommit = async (
    preparedCandidate: LoadedProfileFolderWorkspace,
    expected: WorkspaceSnapshot,
  ): Promise<ProfileFolderAtomicSaveView> => {
    let candidate: LoadedProfileFolderWorkspace;
    try {
      candidate = profileFolderWorkspaceAtRevision(
        preparedCandidate,
        nextRevisionAfter(expected.revision),
      );
    } catch {
      currentView = view(
        'dirty',
        active,
        [failureDiagnostic('DESIGNER_PROFILE_FOLDER_STAGE_FAILED')],
        EMPTY_ACTIONS,
      );
      return currentView;
    }
 

    let id: string;
    try {
      id = createStageId();
      if (
        typeof id !== 'string'
        || !/^[A-Za-z0-9_-]{1,128}$/u.test(id)
      ) {
        throw new Error('invalid-stage-id');
      }
    } catch {
      currentView = view(
        'dirty',
        active,
        [failureDiagnostic('DESIGNER_PROFILE_FOLDER_STAGE_FAILED')],
        EMPTY_ACTIONS,
      );
      return currentView;
    }

    currentView = view('staging', active, Object.freeze([]), EMPTY_ACTIONS);
    ownStageIds.add(id);
    try {
      await options.publication.stage(Object.freeze({
        id,
        expected: cloneSnapshot(expected),
        candidate,
      }));
    } catch {
      currentView = view(
        'dirty',
        active,
        [failureDiagnostic('DESIGNER_PROFILE_FOLDER_STAGE_FAILED')],
        EMPTY_ACTIONS,
      );
      return currentView;
    }
    return commitStaged(id, expected, candidate);
  };

  /**
   * ⛔ A DISPOSED SESSION MUST NEVER ANSWER `saved`.
   *
   * `currentView` is `saved` whenever the folder last settled, so returning it from a write a
   * disposed session did NOT perform tells the caller its edit is on disk when nothing was written.
   * That is a lost update with no filesystem involved, so disposal refuses instead.
   */
  const disposedRefusal = (): ProfileFolderAtomicSaveView => view(
    'dirty',
    active,
    [failureDiagnostic('DESIGNER_PROFILE_FOLDER_STAGE_FAILED')],
    EMPTY_ACTIONS,
  );

  const save = async (
    candidateFiles: readonly ProfileFolderWorkspaceFile[],
  ): Promise<ProfileFolderAtomicSaveView> => {
    if (disposed) return disposedRefusal();

    let candidate: LoadedProfileFolderWorkspace;
    try {
      candidate = await canonicalizeProfileFolderWorkspaceFiles(candidateFiles, digest);
    } catch (error) {
      currentView = view(
        'dirty',
        active,
        [error instanceof ProfileFolderCandidateFailure
          ? candidateFailureDiagnostic(error.kind)
          : failureDiagnostic('DESIGNER_PROFILE_FOLDER_STAGE_FAILED')],
        EMPTY_ACTIONS,
      );
      return currentView;
    }

    let authoritative: AuthoritativeInspection;
    try {
      authoritative = await inspect();
    } catch {
      return setUninspectableConflict(candidate);
    }
    if (authoritative.staging.length > 0) {
      return showRecovery(authoritative.staging);
    }
    // ⛔ FAIL CLOSED OVER A RE-BASED BASELINE. The comparison below can only refuse a stale save
    // while `activeSnapshot` still describes the folder the candidate was built on. If a `reload()`
    // adopted an external change in the meantime, the folder HAS moved under this candidate even
    // though the published snapshot now matches — so the refusal is driven by the baseline that was
    // abandoned, not by a comparison that has already been defeated.
    const abandoned = adoptedExternalBaseline;
    if (abandoned !== undefined) {
      return setConflict(
        candidate,
        authoritative.published.snapshot,
        staleDiagnostic(abandoned, authoritative.published.snapshot),
      );
    }
    if (!snapshotsEqual(authoritative.published.snapshot, activeSnapshot)) {
      return setConflict(
        candidate,
        authoritative.published.snapshot,
        staleDiagnostic(activeSnapshot, authoritative.published.snapshot),
      );
    }
    conflict = undefined;
    selectedRecovery = undefined;
    return stageAndCommit(candidate, authoritative.published.snapshot);
  };

  const refresh = async (): Promise<ProfileFolderAtomicSaveView> => {
    if (disposed) return currentView;
    /**
     * ⛔ A REFRESH IS A READ, AND A READ MUST NOT SPEND A PENDING RESOLUTION DECISION.
     *
     * The bridge's file watcher calls `refresh()` fire-and-forget (`profileFolderBridge.ts:390`)
     * for every change under the folder root — INCLUDING the external write that causes a conflict
     * in the first place. Clearing `conflict`/`selectedRecovery` here used to throw away the
     * candidate the user is deciding about, together with the single-use confirmation that is the
     * only door to `overwrite`: the next `resolve({ action: 'overwrite' })` found no conflict
     * record and answered `conflict` with `actions: ['reload']` and no confirmation, and
     * `recover`/`discard` answered `RECOVERY_STALE` the same way. Reload DISCARDS the pending
     * change, so that view offered the user nothing but losing their edit.
     *
     * `playgroundWorkspaceLink.ts:168-179` already refuses to adopt a `conflict` or `recovery` view
     * for exactly this reason; an unsolicited re-inspection must honour the same invariant. Nothing
     * is lost by holding the view: `overwrite()` re-inspects before it writes, so a folder that
     * moved again is still caught — with a FRESH confirmation — at the moment it matters.
     *
     * Only `conflict` is held. A pending RECOVERY decision is re-derived rather than dropped: the
     * path below re-selects from the staging it finds (`showRecovery`), and clears the selection
     * only when the staged revision is genuinely gone — in which case there is nothing to recover
     * and no decision to spend.
     */
    if (conflict !== undefined) return currentView;
    let authoritative: AuthoritativeInspection;
    try {
      authoritative = await inspect();
    } catch {
      currentView = view(
        'externally-changed',
        active,
        [staleDiagnostic(activeSnapshot)],
        RELOAD_ACTION,
      );
      return currentView;
    }

    if (authoritative.staging.length > 0) {
      return showRecovery(authoritative.staging);
    }

    selectedRecovery = undefined;
    conflict = undefined;
    if (!snapshotsEqual(authoritative.published.snapshot, activeSnapshot)) {
      currentView = view('externally-changed', active, Object.freeze([]), RELOAD_ACTION);
    } else {
      currentView = view('saved', active, Object.freeze([]), EMPTY_ACTIONS);
    }
    return currentView;
  };

  const reload = async (): Promise<ProfileFolderAtomicSaveView> => {
    let authoritative: AuthoritativeInspection;
    try {
      authoritative = await inspect();
    } catch {
      currentView = view(
        'externally-changed',
        active,
        [staleDiagnostic(activeSnapshot)],
        RELOAD_ACTION,
      );
      return currentView;
    }
    if (!snapshotsEqual(authoritative.published.snapshot, activeSnapshot)) {
      // An external change is being ADOPTED. Whoever asked for this reload has the new folder; any
      // candidate prepared against the old one no longer has a baseline, and must not be saved
      // without an explicit overwrite decision.
      adoptedExternalBaseline = cloneSnapshot(activeSnapshot);
    }
    active = authoritative.published;
    activeSnapshot = cloneSnapshot(authoritative.published.snapshot);
    conflict = undefined;
    if (authoritative.staging.length > 0) {
      return showRecovery(authoritative.staging);
    }
    selectedRecovery = undefined;
    currentView = view('saved', active, Object.freeze([]), EMPTY_ACTIONS);
    return currentView;
  };

  const recover = async (): Promise<ProfileFolderAtomicSaveView> => {
    const selected = selectedRecovery;
    selectedRecovery = undefined;
    if (selected === undefined) {
      currentView = view(
        'conflict',
        active,
        [recoveryDiagnostic('DESIGNER_PROFILE_FOLDER_RECOVERY_STALE')],
        RELOAD_ACTION,
      );
      return currentView;
    }

    let authoritative: AuthoritativeInspection;
    try {
      authoritative = await inspect();
    } catch {
      return showRecovery(
        [selected],
        recoveryDiagnostic('DESIGNER_PROFILE_FOLDER_RECOVERY_STALE'),
        'conflict',
        selected.id,
      );
    }
    const currentStage = authoritative.staging.find(record => stagesMatch(record, selected));
    if (
      currentStage === undefined
      || !snapshotsEqual(currentStage.expected, authoritative.published.snapshot)
    ) {
      const stages = authoritative.staging.length === 0 ? [selected] : authoritative.staging;
      return showRecovery(
        stages,
        recoveryDiagnostic('DESIGNER_PROFILE_FOLDER_RECOVERY_STALE'),
        'conflict',
        selected.id,
      );
    }

    let nextRevision: number;
    let candidate: LoadedProfileFolderWorkspace;
    try {
      nextRevision = nextRevisionAfter(authoritative.published.snapshot.revision);
      candidate = await canonicalizeProfileFolderWorkspaceFiles(
        currentStage.candidate.files,
        digest,
        nextRevision,
      );
      if (!snapshotsEqual(candidate.snapshot, currentStage.candidate.snapshot)) {
        throw new SnapshotInspectionFailure();
      }
    } catch {
      return showRecovery(
        authoritative.staging,
        recoveryDiagnostic('DESIGNER_PROFILE_FOLDER_RECOVERY_STALE'),
        'conflict',
        selected.id,
      );
    }

    let beforeCommit: AuthoritativeInspection;
    try {
      beforeCommit = await inspect();
    } catch {
      return showRecovery(
        authoritative.staging,
        recoveryDiagnostic('DESIGNER_PROFILE_FOLDER_RECOVERY_STALE'),
        'conflict',
        selected.id,
      );
    }
    const commitStage = beforeCommit.staging.find(record => stagesMatch(record, currentStage));
    if (
      commitStage === undefined
      || !snapshotsEqual(beforeCommit.published.snapshot, authoritative.published.snapshot)
    ) {
      const stages = beforeCommit.staging.length === 0 ? [currentStage] : beforeCommit.staging;
      return showRecovery(
        stages,
        recoveryDiagnostic('DESIGNER_PROFILE_FOLDER_RECOVERY_STALE'),
        'conflict',
        selected.id,
      );
    }

    try {
      await options.publication.commit(Object.freeze({
        id: selected.id,
        expected: cloneSnapshot(beforeCommit.published.snapshot),
        nextRevision,
      }));
    } catch {
      try {
        const afterFailure = await inspect();
        const stages = afterFailure.staging.length === 0 ? [commitStage] : afterFailure.staging;
        return showRecovery(
          stages,
          snapshotsEqual(afterFailure.published.snapshot, beforeCommit.published.snapshot)
            ? failureDiagnostic('DESIGNER_PROFILE_FOLDER_COMMIT_FAILED')
            : recoveryDiagnostic('DESIGNER_PROFILE_FOLDER_RECOVERY_STALE'),
          snapshotsEqual(afterFailure.published.snapshot, beforeCommit.published.snapshot)
            ? 'recovery'
            : 'conflict',
          selected.id,
        );
      } catch {
        return showRecovery(
          [commitStage],
          failureDiagnostic('DESIGNER_PROFILE_FOLDER_COMMIT_FAILED'),
          'recovery',
          selected.id,
        );
      }
    }
    active = candidate;
    activeSnapshot = cloneSnapshot(candidate.snapshot);
    conflict = undefined;
    // ⛔ RECOVERING SOMEONE ELSE'S STAGE IS NOT THIS SESSION'S SAVE. The lost-update guard is held
    // on behalf of a candidate prepared against an abandoned baseline; publishing a DIFFERENT
    // session's staged revision does not publish that candidate, so disarming the guard here let
    // the next `save()` compare equal against the freshly recovered revision and overwrite it
    // without the explicit decision the guard exists to demand. Only a stage this session itself
    // created clears it.
    if (ownStageIds.has(selected.id)) adoptedExternalBaseline = undefined;
    ownStageIds.delete(selected.id);
    const remaining = beforeCommit.staging.filter(record => record.id !== selected.id);
    if (remaining.length > 0) return showRecovery(remaining);
    currentView = view('saved', active, Object.freeze([]), EMPTY_ACTIONS);
    return currentView;
  };

  const discard = async (): Promise<ProfileFolderAtomicSaveView> => {
    const selected = selectedRecovery;
    selectedRecovery = undefined;
    if (selected === undefined) {
      currentView = view(
        'conflict',
        active,
        [recoveryDiagnostic('DESIGNER_PROFILE_FOLDER_RECOVERY_STALE')],
        RELOAD_ACTION,
      );
      return currentView;
    }
    let authoritative: AuthoritativeInspection;
    try {
      authoritative = await inspect();
    } catch {
      return showRecovery(
        [selected],
        recoveryDiagnostic('DESIGNER_PROFILE_FOLDER_RECOVERY_STALE'),
        'conflict',
        selected.id,
      );
    }
    const currentStage = authoritative.staging.find(record => stagesMatch(record, selected));
    if (currentStage === undefined) {
      const stages = authoritative.staging.length === 0 ? [selected] : authoritative.staging;
      return showRecovery(
        stages,
        recoveryDiagnostic('DESIGNER_PROFILE_FOLDER_RECOVERY_STALE'),
        'conflict',
        selected.id,
      );
    }
    try {
      await options.publication.discard(selected.id);
    } catch {
      return showRecovery(
        authoritative.staging,
        recoveryDiagnostic('DESIGNER_PROFILE_FOLDER_RECOVERY_STALE'),
        'recovery',
        selected.id,
      );
    }
    const remaining = authoritative.staging.filter(record => record.id !== selected.id);
    if (remaining.length > 0) return showRecovery(remaining);
    currentView = snapshotsEqual(authoritative.published.snapshot, activeSnapshot)
      ? view('saved', active, Object.freeze([]), EMPTY_ACTIONS)
      : view('externally-changed', active, Object.freeze([]), RELOAD_ACTION);
    return currentView;
  };

  const overwrite = async (confirmationValue?: string): Promise<ProfileFolderAtomicSaveView> => {
    const currentConflict = conflict;
    if (confirmationValue === undefined) {
      currentView = view(
        'conflict',
        active,
        [confirmationDiagnostic('DESIGNER_PROFILE_FOLDER_CONFIRMATION_REQUIRED')],
        CONFLICT_ACTIONS,
        currentConflict?.confirmation,
      );
      return currentView;
    }
    if (currentConflict === undefined || confirmationValue !== currentConflict.confirmation) {
      currentView = view(
        'conflict',
        active,
        [confirmationDiagnostic('DESIGNER_PROFILE_FOLDER_CONFIRMATION_INVALID')],
        currentConflict === undefined ? RELOAD_ACTION : CONFLICT_ACTIONS,
        currentConflict?.confirmation,
      );
      return currentView;
    }

    conflict = undefined;
    /**
     * ⛔ THE GUARD IS DISARMED BY A COMMIT, NOT BY AN INTENTION.
     *
     * Clearing `adoptedExternalBaseline` here — before `inspect()` and before `stageAndCommit` —
     * disarmed it permanently on three paths that then published NOTHING: an uninspectable folder,
     * foreign staging, and a folder that moved again between the conflict and the overwrite. Since
     * `reload()` has already re-based `activeSnapshot` onto the external change, the next `save()`
     * compared equal and silently committed over that external edit. The guard therefore stays
     * armed across the whole overwrite and is cleared in exactly one place — `commitStaged`, after
     * the publication actually succeeded.
     */
    let authoritative: AuthoritativeInspection;
    try {
      authoritative = await inspect();
    } catch {
      return setUninspectableConflict(currentConflict.candidate);
    }
    if (authoritative.staging.length > 0) {
      return showRecovery(authoritative.staging);
    }
    if (!snapshotsEqual(authoritative.published.snapshot, currentConflict.expectedCurrent)) {
      return setConflict(
        currentConflict.candidate,
        authoritative.published.snapshot,
        staleDiagnostic(currentConflict.expectedCurrent, authoritative.published.snapshot),
      );
    }
    return stageAndCommit(currentConflict.candidate, authoritative.published.snapshot);
  };

  const resolve = async (input: Readonly<{
    readonly action: ProfileFolderResolutionAction;
    readonly confirmation?: string;
  }>): Promise<ProfileFolderAtomicSaveView> => {
    // `reload` is a read; every other resolution publishes, and a disposed session publishes nothing.
    if (disposed) return input.action === 'reload' ? currentView : disposedRefusal();
    switch (input.action) {
      case 'reload':
        return reload();
      case 'recover':
        return recover();
      case 'discard':
        return discard();
      case 'overwrite':
        return overwrite(input.confirmation);
    }
  };

  await refresh();

  /**
   * ⛔ ONE OPERATION AT A TIME, because a compare-and-swap that can be interleaved is not one.
   *
   * `save()` reads the published folder, stages, re-reads and commits across four awaits, and the
   * bridge's file watcher calls `refresh()` fire-and-forget on its own timeline — including on the
   * canonical members `commit()` is writing through. Serialising the session's own operations means
   * no `reload`/`refresh`/`resolve` can land between a save's inspection and its commit and move the
   * baseline that save is swapping against.
   */
  let operations: Promise<unknown> = Promise.resolve();
  const serialized = <TResult>(
    operation: () => Promise<TResult>,
  ): Promise<TResult> => {
    const next = operations.then(operation, operation);
    operations = next.then(() => undefined, () => undefined);
    return next;
  };

  return Object.freeze({
    // ⛔ The module's disposal invariant covers READS too: `currentView` is whatever the folder last
    // settled on, so a disposed session returning it still reports `saved` for a session that can
    // no longer write anything — including one disposed while a save was in flight.
    getView: () => (disposed ? disposedRefusal() : currentView),
    save: (candidateFiles: readonly ProfileFolderWorkspaceFile[]) => serialized(
      () => save(candidateFiles),
    ),
    resolve: (input: Readonly<{
      readonly action: ProfileFolderResolutionAction;
      readonly confirmation?: string;
    }>) => serialized(() => resolve(input)),
    refresh: () => serialized(() => refresh()),
    dispose: () => {
      disposed = true;
      conflict = undefined;
      selectedRecovery = undefined;
    },
  });
};

export interface PlaygroundBrowserWritePermissionHandle {
  readonly queryPermission: (
    options: Readonly<{ readonly mode: 'read' | 'readwrite' }>,
  ) => Promise<'granted' | 'prompt' | 'denied'>;
  readonly requestPermission: (
    options: Readonly<{ readonly mode: 'read' | 'readwrite' }>,
  ) => Promise<'granted' | 'prompt' | 'denied'>;
}

export const createBrowserProfileFolderAtomicSaveSession = async (options: Readonly<{
  readonly loaded: LoadedProfileFolderWorkspace;
  readonly digest?: ProfileFolderDigest;
  readonly createStageId?: () => string;
} & (
  | Readonly<{
      readonly handle: PlaygroundBrowserWritePermissionHandle;
      readonly publication: ProfileFolderAtomicPublicationPort;
    }>
  | Readonly<{
      readonly handle: PlaygroundBrowserDirectoryHandle;
      readonly publication?: undefined;
    }>
)>): Promise<ProfileFolderAtomicSaveSession> => {
  const publication = options.publication ?? createBrowserProfileFolderAtomicPublicationPort({
    handle: options.handle as PlaygroundBrowserDirectoryHandle,
    loaded: options.loaded,
    digest: options.digest,
  });
  const session = await createProfileFolderAtomicSaveSession({ ...options, publication });
  let currentView = session.getView();
  let disposed = false;

  const hasWriteCapabilities = options.publication !== undefined || (
    typeof (options.handle as PlaygroundBrowserDirectoryHandle).getFileHandle === 'function'
    && typeof (options.handle as PlaygroundBrowserDirectoryHandle).getDirectoryHandle === 'function'
    && typeof (options.handle as PlaygroundBrowserDirectoryHandle).removeEntry === 'function'
  );

  const authorizeWrite = async (): Promise<boolean> => {
    try {
      let permission = await options.handle.queryPermission({ mode: 'readwrite' });
      if (permission === 'prompt') {
        permission = await options.handle.requestPermission({ mode: 'readwrite' });
      }
      return permission === 'granted';
    } catch {
      return false;
    }
  };

  const denyWrite = (preserveResolution: boolean): ProfileFolderAtomicSaveView => {
    const prior = session.getView();
    const keepResolution = preserveResolution
      || prior.status === 'recovery'
      || prior.status === 'conflict';
    currentView = view(
      keepResolution ? prior.status : 'dirty',
      prior.active,
      [diagnostic(
        'DESIGNER_PROFILE_FOLDER_WRITE_PERMISSION_DENIED',
        'Write permission for the selected profile folder was not granted.',
        'grant-folder-write-permission',
      )],
      keepResolution ? prior.actions : EMPTY_ACTIONS,
      keepResolution ? prior.confirmation : undefined,
    );
    return currentView;
  };
  const unsupportedWrite = (): ProfileFolderAtomicSaveView => {
    const prior = session.getView();
    currentView = view(
      prior.status === 'conflict' || prior.status === 'recovery' ? prior.status : 'dirty',
      prior.active,
      [diagnostic(
        'DESIGNER_PROFILE_FOLDER_WRITE_UNSUPPORTED',
        'Folder saving requires writable File System Access directory handles with file, directory and removal methods.',
        'use-writable-file-system-access-handles',
      )],
      prior.actions,
      prior.confirmation,
    );
    return currentView;
  };


  return Object.freeze({
    // The wrapper caches its own last view, so it must honour the same disposal invariant.
    getView: () => (disposed ? session.getView() : currentView),
    save: async (candidate: readonly ProfileFolderWorkspaceFile[]) => {
      if (!hasWriteCapabilities) return unsupportedWrite();
      if (!await authorizeWrite()) return denyWrite(false);
      currentView = await session.save(candidate);
      return currentView;
    },
    resolve: async (input: Readonly<{
      readonly action: ProfileFolderResolutionAction;
      readonly confirmation?: string;
    }>) => {
      if (input.action !== 'reload' && !hasWriteCapabilities) return unsupportedWrite();
      if (input.action !== 'reload' && !await authorizeWrite()) return denyWrite(true);
      currentView = await session.resolve(input);
      return currentView;
    },
    refresh: async () => {
      currentView = await session.refresh();
      return currentView;
    },
    dispose: () => {
      disposed = true;
      session.dispose();
    },
  });
};

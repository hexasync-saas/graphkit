import { describe, expect, test } from 'vitest';
import * as playground from '../index.js';

type Row = Readonly<Record<string, unknown>>;
type Hash = `sha256:${string}`;
type WorkspaceFile = Readonly<{
  path: string;
  bytes: Uint8Array;
  hash: Hash;
}>;
type WorkspaceSnapshot = Readonly<{
  revision: number | null;
  files: Readonly<Record<string, Readonly<{ hash: Hash }>>>;
}>;
type LoadedWorkspace = Readonly<{
  files: readonly WorkspaceFile[];
  snapshot: WorkspaceSnapshot;
}>;
type Diagnostic = Readonly<{
  schemaVersion: number;
  id: string;
  code: string;
  severity: string;
  phase: 'compatibility';
  workflowPath: readonly string[];
  sourcePath: readonly string[];
  safeMessage: string;
  safeDetails: Row;
}>;
type StagingRecord = Readonly<{
  id: string;
  expected: WorkspaceSnapshot;
  candidate: LoadedWorkspace;
}>;
type PublicationPort = Readonly<{
  inspect: () => Promise<Readonly<{
    published: LoadedWorkspace;
    staging: readonly StagingRecord[];
  }>>;
  stage: (input: StagingRecord) => Promise<void>;
  commit: (input: Readonly<{
    id: string;
    expected: WorkspaceSnapshot;
    nextRevision: number;
  }>) => Promise<LoadedWorkspace>;
  discard: (id: string) => Promise<void>;
}>;
type SaveView = Readonly<{
  status: 'dirty' | 'externally-changed' | 'conflict' | 'staging' | 'recovery' | 'saved';
  active: LoadedWorkspace;
  diagnostics: readonly Diagnostic[];
  actions: readonly ('reload' | 'recover' | 'discard' | 'overwrite')[];
  confirmation?: string;
}>;
type AtomicSaveSession = Readonly<{
  getView: () => SaveView;
  save: (candidate: readonly WorkspaceFile[]) => Promise<SaveView>;
  resolve: (input: Readonly<{
    action: 'reload' | 'recover' | 'discard' | 'overwrite';
    confirmation?: string;
  }>) => Promise<SaveView>;
  refresh: () => Promise<SaveView>;
  dispose: () => void;
}>;
type CreateAtomicSaveSession = (options: Readonly<{
  loaded: LoadedWorkspace;
  publication: PublicationPort;
  digest?: (algorithm: 'SHA-256', bytes: Uint8Array) => Promise<ArrayBuffer>;
  createStageId?: () => string;
}>) => Promise<AtomicSaveSession>;

const api = playground as unknown as Row;

const requireFunction = <T,>(name: string): T => {
  const candidate = api[name];
  expect(candidate, `Missing public Story 2.8 contract: ${name}`).toBeTypeOf('function');
  return candidate as T;
};

const encoder = new TextEncoder();
const texts = Object.freeze({
  baselineDesigner: 'schemaVersion: designer-profile/v1\nid: orders\ntheme: daylight\n',
  candidateDesigner: 'schemaVersion: designer-profile/v1\nid: orders\ntheme: midnight\n',
  externalDesigner: 'schemaVersion: designer-profile/v1\nid: orders\ntheme: graphite\n',
  racingDesigner: 'schemaVersion: designer-profile/v1\nid: orders\ntheme: sunrise\n',
  connectivity: 'default: directional\ncycles: allowed\n',
  baselineSample: 'name: Order sync\nsteps: []\n',
  candidateSample: 'name: Order sync\nsteps:\n  - validate\n',
});

const fixedMember = (path: string, text: string, hash: Hash): WorkspaceFile => Object.freeze({
  path,
  bytes: encoder.encode(text),
  hash,
});

const cloneSnapshot = (snapshot: WorkspaceSnapshot): WorkspaceSnapshot => Object.freeze({
  revision: snapshot.revision,
  files: Object.freeze(Object.fromEntries(
    Object.entries(snapshot.files).map(([path, file]) => [path, Object.freeze({ hash: file.hash })]),
  )),
});

const workspace = (
  revision: number | null,
  files: readonly WorkspaceFile[],
): LoadedWorkspace => {
  const ownedFiles = Object.freeze(files.map(file => Object.freeze({
    path: file.path,
    bytes: file.bytes.slice(),
    hash: file.hash,
  })));
  return Object.freeze({
    files: ownedFiles,
    snapshot: Object.freeze({
      revision,
      files: Object.freeze(Object.fromEntries(
        ownedFiles.map(file => [file.path, Object.freeze({ hash: file.hash })]),
      )),
    }),
  });
};

const cloneWorkspace = (value: LoadedWorkspace): LoadedWorkspace => workspace(
  value.snapshot.revision,
  value.files,
);

const BASELINE = workspace(7, Object.freeze([
  fixedMember(
    'designer.yaml',
    texts.baselineDesigner,
    'sha256:e2035db12695af991c6f2f1abecb353f90328162a9e7d45ca4d996ea7903b90a',
  ),
  fixedMember(
    'rules/connectivity.yaml',
    texts.connectivity,
    'sha256:fa3db59be0b093a746bb5f2a386def43bab0ed068a49dde84d15051d2c982d0d',
  ),
  fixedMember(
    'samples/order-sync.yaml',
    texts.baselineSample,
    'sha256:dfe94e7f94feb54f5a6e1a040da63fd3e8551eafb48a8a31436a1a386c7f65bf',
  ),
]));

const CANDIDATE_AT_REVISION_8 = workspace(8, Object.freeze([
  fixedMember(
    'designer.yaml',
    texts.candidateDesigner,
    'sha256:3bf222cf3b904d4321f86767fe36883fdfef76e23e4385031d4565e96dc3feec',
  ),
  fixedMember(
    'rules/connectivity.yaml',
    texts.connectivity,
    'sha256:fa3db59be0b093a746bb5f2a386def43bab0ed068a49dde84d15051d2c982d0d',
  ),
  fixedMember(
    'samples/order-sync.yaml',
    texts.candidateSample,
    'sha256:d8520d6c7fa1816ce95aaeb4fc5a91d6cb5c94c6e6aebe605d28c9590a7ff511',
  ),
]));

const EXTERNAL_AT_REVISION_8 = workspace(8, Object.freeze([
  fixedMember(
    'designer.yaml',
    texts.externalDesigner,
    'sha256:68030185b00cac3db41c852e7ba36e2395f4303f403205e3326b28130d2539a7',
  ),
  BASELINE.files[1]!,
  BASELINE.files[2]!,
]));

const EXTERNAL_WITH_SAME_REVISION = workspace(7, EXTERNAL_AT_REVISION_8.files);
const EXTERNAL_WITH_SAME_REVISION_PATH_CHANGE = workspace(7, Object.freeze([
  BASELINE.files[0]!,
  BASELINE.files[1]!,
  Object.freeze({ ...BASELINE.files[2]!, path: 'samples/renamed-order-sync.yaml' }),
]));

const RACING_AT_REVISION_9 = workspace(9, Object.freeze([
  fixedMember(
    'designer.yaml',
    texts.racingDesigner,
    'sha256:5415be50f277ba2b24b5730382360a9a4341330bbbcd6e7124e9c5b34a650e70',
  ),
  BASELINE.files[1]!,
  BASELINE.files[2]!,
]));

const candidateFiles = (): WorkspaceFile[] => CANDIDATE_AT_REVISION_8.files.map(file => ({
  path: file.path,
  bytes: file.bytes.slice(),
  hash: file.hash,
}));

const digest = async (
  algorithm: 'SHA-256',
  bytes: Uint8Array,
): Promise<ArrayBuffer> => globalThis.crypto.subtle.digest(algorithm, bytes.slice());

const snapshotsEqual = (left: WorkspaceSnapshot, right: WorkspaceSnapshot): boolean => (
  left.revision === right.revision
  && JSON.stringify(left.files) === JSON.stringify(right.files)
);

interface PublicationDouble {
  readonly port: PublicationPort;
  readonly trace: string[];
  readonly receivedCandidates: LoadedWorkspace[];
  readonly clearTrace: () => void;
  readonly published: () => LoadedWorkspace;
  readonly staging: () => readonly StagingRecord[];
  readonly raceAfterNextStage: (next: LoadedWorkspace) => void;
  readonly failNextInspect: () => void;
}

const publicationDouble = (
  initialPublished: LoadedWorkspace,
  initialStaging: readonly StagingRecord[] = [],
  failures: Readonly<{
    failStageAt?: string;
    failCommit?: boolean;
    raceBeforeCommit?: LoadedWorkspace;
  }> = {},
): PublicationDouble => {
  let published = cloneWorkspace(initialPublished);
  let stagedRace: LoadedWorkspace | undefined;
  let commitRace = failures.raceBeforeCommit === undefined
    ? undefined
    : cloneWorkspace(failures.raceBeforeCommit);
  const trace: string[] = [];
  const receivedCandidates: LoadedWorkspace[] = [];
  const stages = new Map<string, StagingRecord>();
  for (const record of initialStaging) {
    stages.set(record.id, Object.freeze({
      id: record.id,
      expected: cloneSnapshot(record.expected),
      candidate: cloneWorkspace(record.candidate),
    }));
  }

  let inspectFailures = 0;
  const port: PublicationPort = Object.freeze({
    inspect: async () => {
      if (inspectFailures > 0) {
        inspectFailures -= 1;
        trace.push('inspect:unavailable');
        throw new Error('injected inspection failure with unsafe platform detail');
      }
      trace.push(`inspect:${published.snapshot.revision}`);
      return Object.freeze({
        published: cloneWorkspace(published),
        staging: Object.freeze([...stages.values()].map(record => Object.freeze({
          id: record.id,
          expected: cloneSnapshot(record.expected),
          candidate: cloneWorkspace(record.candidate),
        }))),
      });
    },
    stage: async (input) => {
      trace.push(`stage:start:${input.id}`);
      receivedCandidates.push(input.candidate);
      const stagedFiles: WorkspaceFile[] = [];
      for (const file of input.candidate.files) {
        trace.push(`stage:member:${input.id}:${file.path}`);
        stagedFiles.push(Object.freeze({
          path: file.path,
          bytes: file.bytes.slice(),
          hash: file.hash,
        }));
        if (file.path === failures.failStageAt) {
          throw new Error('injected stage interruption with unsafe platform detail');
        }
      }
      stages.set(input.id, Object.freeze({
        id: input.id,
        expected: cloneSnapshot(input.expected),
        candidate: workspace(input.candidate.snapshot.revision, stagedFiles),
      }));
      trace.push(`stage:complete:${input.id}`);
      if (stagedRace !== undefined) {
        published = cloneWorkspace(stagedRace);
        trace.push(`external-publish:${published.snapshot.revision}`);
        stagedRace = undefined;
      }
    },
    commit: async (input) => {
      trace.push(`commit:${input.id}:${input.nextRevision}`);
      if (commitRace !== undefined) {
        published = cloneWorkspace(commitRace);
        trace.push(`external-publish:${published.snapshot.revision}`);
        commitRace = undefined;
      }
      if (failures.failCommit) {
        throw new Error('injected commit interruption with unsafe platform detail');
      }
      const record = stages.get(input.id);
      if (record === undefined) throw new Error('missing staged candidate');
      if (!snapshotsEqual(input.expected, published.snapshot)) {
        throw new Error('stale expected snapshot');
      }
      if (!snapshotsEqual(record.expected, input.expected)) {
        throw new Error('stage expected snapshot mismatch');
      }
      published = workspace(input.nextRevision, record.candidate.files);
      stages.delete(input.id);
      return cloneWorkspace(published);
    },
    discard: async (id) => {
      trace.push(`discard:${id}`);
      stages.delete(id);
    },
  });

  return Object.freeze({
    port,
    trace,
    receivedCandidates,
    clearTrace: () => { trace.length = 0; },
    published: () => cloneWorkspace(published),
    staging: () => Object.freeze([...stages.values()].map(record => Object.freeze({
      id: record.id,
      expected: cloneSnapshot(record.expected),
      candidate: cloneWorkspace(record.candidate),
    }))),
    raceAfterNextStage: (next: LoadedWorkspace) => { stagedRace = cloneWorkspace(next); },
    failNextInspect: () => { inspectFailures += 1; },
  });
};

const stageIds = (...ids: readonly string[]): (() => string) => {
  let index = 0;
  return () => {
    const id = ids[index];
    if (id === undefined) throw new Error('The test did not provision another deterministic stage id.');
    index += 1;
    return id;
  };
};

const writeTrace = (trace: readonly string[]): readonly string[] => trace.filter(
  event => event.startsWith('stage:') || event.startsWith('commit:') || event.startsWith('discard:'),
);

const expectSafeDiagnostic = (view: SaveView, code: string): void => {
  const value = view.diagnostics.find(diagnosticValue => diagnosticValue.code === code);
  expect(value).toEqual(expect.objectContaining({
    schemaVersion: 1,
    code,
    phase: 'compatibility',
    workflowPath: expect.any(Array),
    sourcePath: expect.any(Array),
    safeMessage: expect.any(String),
    safeDetails: expect.any(Object),
  }));
  const serialized = JSON.stringify(value);
  expect(serialized).not.toContain(texts.candidateDesigner);
  expect(serialized).not.toContain('injected');
  expect(serialized).not.toContain('://');
  expect(serialized).not.toContain('Uint8Array');
};

const abandonedStage = (id: string): StagingRecord => Object.freeze({
  id,
  expected: cloneSnapshot(BASELINE.snapshot),
  candidate: cloneWorkspace(CANDIDATE_AT_REVISION_8),
});

// RED activation: remove `.skip` from exactly one scenario at a time. Runtime lookup is
// intentionally each scenario's first public-contract assertion, so the absent Story 2.8
// factory fails with one actionable missing-contract message before implementation begins.
describe('Story 2.8 — save folder workspaces atomically', () => {
  test('[P0] allows only the first writer from one snapshot to publish (AC-1, AC-2)', async () => {
    const createSession = requireFunction<CreateAtomicSaveSession>(
      'createProfileFolderAtomicSaveSession',
    );
    const publication = publicationDouble(BASELINE);
    const firstWriter = await createSession({
      loaded: BASELINE,
      publication: publication.port,
      digest,
      createStageId: stageIds('writer-one-stage'),
    });
    const secondWriter = await createSession({
      loaded: BASELINE,
      publication: publication.port,
      digest,
      createStageId: stageIds('writer-two-must-not-stage'),
    });
    publication.clearTrace();

    const callerCandidate = candidateFiles();
    const first = await firstWriter.save(callerCandidate);

    expect(first).toMatchObject({
      status: 'saved',
      active: CANDIDATE_AT_REVISION_8,
      diagnostics: [],
    });
    expect(publication.published()).toEqual(CANDIDATE_AT_REVISION_8);
    expect(publication.trace.filter(event => event.startsWith('inspect:'))).toEqual([
      'inspect:7',
      'inspect:7',
    ]);
    expect(publication.trace.filter(event => event.startsWith('stage:member:'))).toEqual([
      'stage:member:writer-one-stage:designer.yaml',
      'stage:member:writer-one-stage:rules/connectivity.yaml',
      'stage:member:writer-one-stage:samples/order-sync.yaml',
    ]);
    expect(publication.trace.filter(event => event.startsWith('commit:'))).toEqual([
      'commit:writer-one-stage:8',
    ]);
    expect(publication.trace.indexOf('stage:complete:writer-one-stage')).toBeLessThan(
      publication.trace.indexOf('inspect:7', 1),
    );
    expect(publication.trace.indexOf('inspect:7', 1)).toBeLessThan(
      publication.trace.indexOf('commit:writer-one-stage:8'),
    );

    callerCandidate[0]!.bytes.fill(0);
    expect(publication.receivedCandidates[0]).toEqual(CANDIDATE_AT_REVISION_8);
    expect(publication.published()).toEqual(CANDIDATE_AT_REVISION_8);

    publication.clearTrace();
    const stale = await secondWriter.save(candidateFiles());

    expect(stale.status).toBe('conflict');
    expect(stale.active).toBe(BASELINE);
    expect(stale.actions).toEqual(['reload', 'overwrite']);
    expect(stale.confirmation).toEqual(expect.any(String));
    expectSafeDiagnostic(stale, 'DESIGNER_PROFILE_FOLDER_SNAPSHOT_STALE');
    expect(publication.trace[0]).toBe('inspect:8');
    expect(writeTrace(publication.trace)).toEqual([]);
    expect(publication.published()).toEqual(CANDIDATE_AT_REVISION_8);

    const sameRevisionPublication = publicationDouble(EXTERNAL_WITH_SAME_REVISION);
    const sameRevisionWriter = await createSession({
      loaded: BASELINE,
      publication: sameRevisionPublication.port,
      digest,
      createStageId: stageIds('same-revision-must-not-stage'),
    });
    sameRevisionPublication.clearTrace();
    const sameRevisionConflict = await sameRevisionWriter.save(candidateFiles());
    expect(sameRevisionConflict.status).toBe('conflict');
    expectSafeDiagnostic(
      sameRevisionConflict,
      'DESIGNER_PROFILE_FOLDER_SNAPSHOT_STALE',
    );
    expect(sameRevisionPublication.trace).toEqual(['inspect:7']);
    expect(writeTrace(sameRevisionPublication.trace)).toEqual([]);

    const pathChangePublication = publicationDouble(EXTERNAL_WITH_SAME_REVISION_PATH_CHANGE);
    const pathChangeWriter = await createSession({
      loaded: BASELINE,
      publication: pathChangePublication.port,
      digest,
      createStageId: stageIds('path-change-must-not-stage'),
    });
    pathChangePublication.clearTrace();
    const pathChangeConflict = await pathChangeWriter.save(candidateFiles());
    expect(pathChangeConflict.status).toBe('conflict');
    expectSafeDiagnostic(pathChangeConflict, 'DESIGNER_PROFILE_FOLDER_SNAPSHOT_STALE');
    expect(pathChangePublication.trace).toEqual(['inspect:7']);
    expect(writeTrace(pathChangePublication.trace)).toEqual([]);

    const commitRacePublication = publicationDouble(BASELINE, [], {
      raceBeforeCommit: EXTERNAL_AT_REVISION_8,
    });
    const commitRaceWriter = await createSession({
      loaded: BASELINE,
      publication: commitRacePublication.port,
      digest,
      createStageId: stageIds('commit-race-stage'),
    });
    commitRacePublication.clearTrace();
    const commitRaceConflict = await commitRaceWriter.save(candidateFiles());
    expect(commitRaceConflict.status).toBe('conflict');
    expectSafeDiagnostic(commitRaceConflict, 'DESIGNER_PROFILE_FOLDER_SNAPSHOT_STALE');
    expect(commitRacePublication.trace).toContain('external-publish:8');
    expect(commitRacePublication.trace.filter(event => event.startsWith('commit:'))).toEqual([
      'commit:commit-race-stage:8',
    ]);
    expect(commitRacePublication.staging()).toHaveLength(1);
  });

  test('[P0] keeps the prior revision authoritative across stage and commit interruption (AC-2)', async () => {
    const createSession = requireFunction<CreateAtomicSaveSession>(
      'createProfileFolderAtomicSaveSession',
    );
    const stageFailure = publicationDouble(BASELINE, [], {
      failStageAt: 'rules/connectivity.yaml',
    });
    const stageSession = await createSession({
      loaded: BASELINE,
      publication: stageFailure.port,
      digest,
      createStageId: stageIds('interrupted-stage'),
    });
    stageFailure.clearTrace();
    const stageCandidate = candidateFiles();

    const failedStage = await stageSession.save(stageCandidate);
    stageCandidate[0]!.bytes.fill(0);

    expect(stageFailure.trace.filter(event => event.startsWith('stage:member:'))).toEqual([
      'stage:member:interrupted-stage:designer.yaml',
      'stage:member:interrupted-stage:rules/connectivity.yaml',
    ]);
    expect(stageFailure.trace.some(event => event.startsWith('stage:complete:'))).toBe(false);
    expect(stageFailure.trace.some(event => event.startsWith('commit:'))).toBe(false);
    expect(stageFailure.receivedCandidates[0]).toEqual(CANDIDATE_AT_REVISION_8);
    expect(stageFailure.published()).toEqual(BASELINE);
    expect(failedStage.active).toBe(BASELINE);
    expectSafeDiagnostic(failedStage, 'DESIGNER_PROFILE_FOLDER_STAGE_FAILED');

    const commitFailure = publicationDouble(BASELINE, [], { failCommit: true });
    const commitSession = await createSession({
      loaded: BASELINE,
      publication: commitFailure.port,
      digest,
      createStageId: stageIds('commit-interruption'),
    });
    commitFailure.clearTrace();

    const failedCommit = await commitSession.save(candidateFiles());

    expect(commitFailure.trace.filter(event => event.startsWith('stage:member:'))).toEqual([
      'stage:member:commit-interruption:designer.yaml',
      'stage:member:commit-interruption:rules/connectivity.yaml',
      'stage:member:commit-interruption:samples/order-sync.yaml',
    ]);
    expect(commitFailure.trace.indexOf('stage:complete:commit-interruption')).toBeLessThan(
      commitFailure.trace.indexOf('commit:commit-interruption:8'),
    );
    expect(commitFailure.trace.filter(event => event.startsWith('inspect:'))).toEqual([
      'inspect:7',
      'inspect:7',
      'inspect:7',
    ]);
    expect(commitFailure.trace.filter(event => event.startsWith('commit:'))).toEqual([
      'commit:commit-interruption:8',
    ]);
    expect(commitFailure.published()).toEqual(BASELINE);
    expect(failedCommit.active).toBe(BASELINE);
    expectSafeDiagnostic(failedCommit, 'DESIGNER_PROFILE_FOLDER_COMMIT_FAILED');
  });

  test('[P0] makes recovery and destructive resolution explicit, one-shot, and re-compared (AC-1, AC-3)', async () => {
    const createSession = requireFunction<CreateAtomicSaveSession>(
      'createProfileFolderAtomicSaveSession',
    );

    const recoveryPublication = publicationDouble(BASELINE, [abandonedStage('recoverable-stage')]);
    const recoverySession = await createSession({
      loaded: BASELINE,
      publication: recoveryPublication.port,
      digest,
      createStageId: stageIds('unused-recovery-stage'),
    });
    recoveryPublication.clearTrace();
    const recovery = await recoverySession.refresh();

    expect(recovery.status).toBe('recovery');
    expect(recovery.actions).toEqual(expect.arrayContaining(['reload', 'recover', 'discard']));
    expectSafeDiagnostic(recovery, 'DESIGNER_PROFILE_FOLDER_RECOVERY_REQUIRED');
    expect(recoveryPublication.trace).toEqual(['inspect:7']);
    expect(writeTrace(recoveryPublication.trace)).toEqual([]);
    expect(recoveryPublication.staging()).toHaveLength(1);

    recoveryPublication.clearTrace();
    const blockedByRecovery = await recoverySession.save(candidateFiles());
    expect(blockedByRecovery.status).toBe('recovery');
    expectSafeDiagnostic(blockedByRecovery, 'DESIGNER_PROFILE_FOLDER_RECOVERY_REQUIRED');
    expect(recoveryPublication.trace).toEqual(['inspect:7']);
    expect(writeTrace(recoveryPublication.trace)).toEqual([]);

    recoveryPublication.clearTrace();
    const recovered = await recoverySession.resolve({ action: 'recover' });
    expect(recovered.status).toBe('saved');
    expect(recoveryPublication.published()).toEqual(CANDIDATE_AT_REVISION_8);
    expect(recoveryPublication.trace).toEqual([
      'inspect:7',
      'inspect:7',
      'commit:recoverable-stage:8',
    ]);

    const discardPublication = publicationDouble(BASELINE, [abandonedStage('discarded-stage')]);
    const discardSession = await createSession({
      loaded: BASELINE,
      publication: discardPublication.port,
      digest,
      createStageId: stageIds('unused-discard-stage'),
    });
    await discardSession.refresh();
    discardPublication.clearTrace();
    await discardSession.resolve({ action: 'discard' });
    expect(discardPublication.published()).toEqual(BASELINE);
    expect(discardPublication.staging()).toEqual([]);
    expect(discardPublication.trace.filter(event => event.startsWith('discard:'))).toEqual([
      'discard:discarded-stage',
    ]);
    expect(discardPublication.trace.some(event => event.startsWith('commit:'))).toBe(false);

    const staleRecoveryPublication = publicationDouble(
      EXTERNAL_AT_REVISION_8,
      [abandonedStage('stale-recovery-stage')],
    );
    const staleRecoverySession = await createSession({
      loaded: BASELINE,
      publication: staleRecoveryPublication.port,
      digest,
      createStageId: stageIds('stale-recovery-must-not-stage'),
    });
    staleRecoveryPublication.clearTrace();
    const staleRecovery = await staleRecoverySession.resolve({ action: 'recover' });
    expect(staleRecovery.status).toBe('conflict');
    expectSafeDiagnostic(staleRecovery, 'DESIGNER_PROFILE_FOLDER_RECOVERY_STALE');
    expect(staleRecoveryPublication.trace.some(event => event.startsWith('commit:'))).toBe(false);

    const multipleRecoveryPublication = publicationDouble(BASELINE, [
      abandonedStage('first-stage'),
      abandonedStage('second-stage'),
    ]);
    const multipleRecoverySession = await createSession({
      loaded: BASELINE,
      publication: multipleRecoveryPublication.port,
      digest,
      createStageId: stageIds('multiple-recovery-must-not-stage'),
    });
    const firstRecovered = await multipleRecoverySession.resolve({ action: 'recover' });
    expect(firstRecovered.status).toBe('recovery');
    expect(firstRecovered.actions).toEqual(expect.arrayContaining(['recover', 'discard']));
    expect(multipleRecoveryPublication.staging().map(value => value.id)).toEqual(['second-stage']);

    const maximumWorkspace = workspace(Number.MAX_SAFE_INTEGER, BASELINE.files);
    const maximumCandidate = workspace(Number.MAX_SAFE_INTEGER, CANDIDATE_AT_REVISION_8.files);
    const maximumRecoveryPublication = publicationDouble(maximumWorkspace, [Object.freeze({
      id: 'maximum-stage',
      expected: maximumWorkspace.snapshot,
      candidate: maximumCandidate,
    })]);
    const maximumRecoverySession = await createSession({
      loaded: maximumWorkspace,
      publication: maximumRecoveryPublication.port,
      digest,
      createStageId: stageIds('maximum-must-not-stage'),
    });
    const exhaustedRevision = await maximumRecoverySession.resolve({ action: 'recover' });
    expect(exhaustedRevision.status).toBe('conflict');
    expectSafeDiagnostic(exhaustedRevision, 'DESIGNER_PROFILE_FOLDER_RECOVERY_STALE');

    const opaqueId = 'ssh://user:secret@example.test/private-stage';
    const opaquePublication = publicationDouble(BASELINE, [abandonedStage(opaqueId)]);
    const opaqueSession = await createSession({
      loaded: BASELINE,
      publication: opaquePublication.port,
      digest,
      createStageId: stageIds('opaque-must-not-stage'),
    });
    expect(JSON.stringify(opaqueSession.getView().diagnostics)).not.toContain(opaqueId);

    const reloadPublication = publicationDouble(EXTERNAL_AT_REVISION_8);
    const reloadSession = await createSession({
      loaded: BASELINE,
      publication: reloadPublication.port,
      digest,
      createStageId: stageIds('reload-must-not-stage'),
    });
    await reloadSession.save(candidateFiles());
    reloadPublication.clearTrace();
    const reloaded = await reloadSession.resolve({ action: 'reload' });
    expect(reloaded.active).toEqual(EXTERNAL_AT_REVISION_8);
    expect(reloadPublication.trace[0]).toBe('inspect:8');
    expect(writeTrace(reloadPublication.trace)).toEqual([]);

    const racePublication = publicationDouble(EXTERNAL_AT_REVISION_8);
    const raceSession = await createSession({
      loaded: BASELINE,
      publication: racePublication.port,
      digest,
      createStageId: stageIds('raced-overwrite-stage'),
    });
    const initialRaceConflict = await raceSession.save(candidateFiles());
    expect(initialRaceConflict.confirmation).toEqual(expect.any(String));
    const raceConfirmation = initialRaceConflict.confirmation!;
    racePublication.raceAfterNextStage(RACING_AT_REVISION_9);
    racePublication.clearTrace();

    const raced = await raceSession.resolve({
      action: 'overwrite',
      confirmation: raceConfirmation,
    });

    expect(raced.status).toBe('conflict');
    expect(racePublication.trace.filter(event => event.startsWith('inspect:'))).toEqual([
      'inspect:8',
      'inspect:9',
    ]);
    expect(racePublication.trace).toContain('external-publish:9');
    expect(racePublication.trace.some(event => event.startsWith('commit:'))).toBe(false);
    expect(racePublication.published()).toEqual(RACING_AT_REVISION_9);
    expectSafeDiagnostic(raced, 'DESIGNER_PROFILE_FOLDER_SNAPSHOT_STALE');

    racePublication.clearTrace();
    const consumedRaceConfirmation = await raceSession.resolve({
      action: 'overwrite',
      confirmation: raceConfirmation,
    });
    expect(writeTrace(racePublication.trace)).toEqual([]);
    expectSafeDiagnostic(
      consumedRaceConfirmation,
      'DESIGNER_PROFILE_FOLDER_CONFIRMATION_INVALID',
    );

    const overwritePublication = publicationDouble(EXTERNAL_AT_REVISION_8);
    const overwriteSession = await createSession({
      loaded: BASELINE,
      publication: overwritePublication.port,
      digest,
      createStageId: stageIds('confirmed-overwrite-stage'),
    });
    const overwriteConflict = await overwriteSession.save(candidateFiles());
    expect(overwriteConflict.confirmation).toEqual(expect.any(String));
    const overwriteConfirmation = overwriteConflict.confirmation!;

    overwritePublication.clearTrace();
    const mismatched = await overwriteSession.resolve({
      action: 'overwrite',
      confirmation: `${overwriteConfirmation}-mismatch`,
    });
    expect(writeTrace(overwritePublication.trace)).toEqual([]);
    expectSafeDiagnostic(mismatched, 'DESIGNER_PROFILE_FOLDER_CONFIRMATION_INVALID');

    overwritePublication.clearTrace();
    const overwritten = await overwriteSession.resolve({
      action: 'overwrite',
      confirmation: overwriteConfirmation,
    });
    expect(overwritten.status).toBe('saved');
    expect(overwritePublication.trace.filter(event => event.startsWith('inspect:'))).toEqual([
      'inspect:8',
      'inspect:8',
    ]);
    expect(overwritePublication.trace.filter(event => event.startsWith('commit:'))).toEqual([
      'commit:confirmed-overwrite-stage:9',
    ]);
    expect(overwritePublication.published()).toEqual(workspace(9, CANDIDATE_AT_REVISION_8.files));

    overwritePublication.clearTrace();
    const reused = await overwriteSession.resolve({
      action: 'overwrite',
      confirmation: overwriteConfirmation,
    });
    expect(writeTrace(overwritePublication.trace)).toEqual([]);
    expectSafeDiagnostic(reused, 'DESIGNER_PROFILE_FOLDER_CONFIRMATION_INVALID');
  });

  /**
   * ⛔ THE LOST UPDATE MEASURED ON A REAL REMOTE HOST (code serve-web 1.140.0), 1 run in 9.
   *
   * `save()`'s only lost-update guard is `published === activeSnapshot`. `reload()` REPLACES
   * `activeSnapshot`, and the playground's workspace sampler adopts every `externally-changed` view
   * by calling `resolve({ action: 'reload' })` on a 500 ms timer — a timer that `stopPlayground`
   * did not stop. When that tick landed between the external write and the save, the guard was
   * re-based onto the external change itself and compared it against itself, so the save that
   * should have been refused answered `saved` and the external edit was silently overwritten.
   *
   * Deterministic here: the adoption is driven explicitly rather than waited for.
   */
  test('a save whose baseline a concurrent reload re-based is refused, never saved', async () => {
    const createSession = requireFunction<CreateAtomicSaveSession>(
      'createProfileFolderAtomicSaveSession',
    );
    const publication = publicationDouble(BASELINE);
    const session = await createSession({
      loaded: BASELINE,
      publication: publication.port,
      digest,
      createStageId: stageIds('rebased-baseline-stage'),
    });

    // A second session over a folder that has ALREADY moved behind its back — exactly what
    // `workspace.fs` does for a second editor, a `git pull`, or the conflict probe.
    const externalPublication = publicationDouble(EXTERNAL_WITH_SAME_REVISION);
    const racedSession = await createSession({
      loaded: BASELINE,
      publication: externalPublication.port,
      digest,
      createStageId: stageIds('rebased-raced-stage'),
    });

    // The bridge's watcher reports the change, and the sampler ADOPTS it.
    expect((await racedSession.refresh()).status).toBe('externally-changed');
    const adopted = await racedSession.resolve({ action: 'reload' });
    expect(adopted.status).toBe('saved');
    expect(adopted.active).toEqual(EXTERNAL_WITH_SAME_REVISION);

    // ⛔ The candidate was prepared against the PRE-adoption folder. It must not be published.
    externalPublication.clearTrace();
    const refused = await racedSession.save(candidateFiles());
    expect(refused.status).toBe('conflict');
    expect(refused.actions).toEqual(['reload', 'overwrite']);
    expect(refused.confirmation).toEqual(expect.any(String));
    expectSafeDiagnostic(refused, 'DESIGNER_PROFILE_FOLDER_SNAPSHOT_STALE');
    expect(writeTrace(externalPublication.trace)).toEqual([]);
    expect(externalPublication.published()).toEqual(EXTERNAL_WITH_SAME_REVISION);

    // And the documented way out still works, with a fresh single-use confirmation.
    const overwritten = await racedSession.resolve({
      action: 'overwrite',
      confirmation: refused.confirmation!,
    });
    expect(overwritten.status).toBe('saved');
    expect(overwritten.active.snapshot.revision).toBe(8);

    // A second, UNRACED session is unaffected: a save with an intact baseline still publishes.
    const clean = await session.save(candidateFiles());
    expect(clean.status).toBe('saved');
    expect(publication.published()).toEqual(workspace(8, CANDIDATE_AT_REVISION_8.files));
  });

  /**
   * ⛔ A BACKGROUND READ SPENT THE USER'S CONFLICT DECISION — measured on the VS Code 1.90.0 floor
   * host as `profile-folder-conflict-third-shape`, roughly 1 run in 5.
   *
   * `profileFolderBridge.ts:390` calls `session.refresh()` fire-and-forget from the folder's file
   * watcher, and the external write that CAUSES the conflict is itself a watched change. When that
   * refresh landed between the refused `save()` and the user's `overwrite`, `refresh()` cleared
   * `conflict` and `selectedRecovery` unconditionally — so the overwrite arrived with no conflict
   * record and was answered `conflict` + `actions: ["reload"]` + NO confirmation, and a recovery
   * decision was answered `RECOVERY_STALE` + `["reload"]`. Reload DISCARDS the pending change, so
   * the only offered action loses the user's edit: a dead end on the exact path the conflict
   * machinery exists to protect. `playgroundWorkspaceLink.ts:168-179` already refuses to adopt a
   * `conflict` or `recovery` view for precisely this reason; `refresh()` must honour the same
   * invariant. A refresh is a READ, and a read may not spend a pending resolution decision.
   */
  test('a background refresh does not spend a pending conflict or recovery decision', async () => {
    const createSession = requireFunction<CreateAtomicSaveSession>(
      'createProfileFolderAtomicSaveSession',
    );

    // ── The overwrite decision ────────────────────────────────────────────────────────────────
    const publication = publicationDouble(EXTERNAL_WITH_SAME_REVISION);
    const session = await createSession({
      loaded: BASELINE,
      publication: publication.port,
      digest,
      createStageId: stageIds('watcher-refresh-overwrite-stage'),
    });

    const conflicted = await session.save(candidateFiles());
    expect(conflicted.status).toBe('conflict');
    expect(conflicted.actions).toEqual(['reload', 'overwrite']);
    const confirmation = conflicted.confirmation;
    expect(confirmation).toEqual(expect.any(String));

    // The watcher's fire-and-forget re-inspection for the very write that caused the conflict.
    const refreshed = await session.refresh();
    expect(refreshed.status).toBe('conflict');
    expect(refreshed.actions).toEqual(['reload', 'overwrite']);
    expect(refreshed.confirmation).toBe(confirmation);

    publication.clearTrace();
    const overwritten = await session.resolve({ action: 'overwrite', confirmation });
    expect(overwritten.status).toBe('saved');
    expect(overwritten.active.snapshot.revision).toBe(8);
    expect(publication.published()).toEqual(workspace(8, CANDIDATE_AT_REVISION_8.files));

    // Still single-use: the spent token must never settle a second revision.
    const replayed = await session.resolve({ action: 'overwrite', confirmation });
    expect(replayed.status).not.toBe('saved');
    expectSafeDiagnostic(replayed, 'DESIGNER_PROFILE_FOLDER_CONFIRMATION_INVALID');
    expect(publication.published()).toEqual(workspace(8, CANDIDATE_AT_REVISION_8.files));

    // ── The recovery decision ─────────────────────────────────────────────────────────────────
    const recoveryPublication = publicationDouble(BASELINE, [abandonedStage('watched-stage')]);
    const recoverySession = await createSession({
      loaded: BASELINE,
      publication: recoveryPublication.port,
      digest,
      createStageId: stageIds('watcher-refresh-recovery-must-not-stage'),
    });
    const recovery = await recoverySession.save(candidateFiles());
    expect(recovery.status).toBe('recovery');
    expect(recovery.actions).toEqual(expect.arrayContaining(['recover', 'discard']));

    const refreshedRecovery = await recoverySession.refresh();
    expect(refreshedRecovery.status).toBe('recovery');
    expect(refreshedRecovery.actions).toEqual(expect.arrayContaining(['recover', 'discard']));

    const recovered = await recoverySession.resolve({ action: 'recover' });
    expect(recovered.status).toBe('saved');
    expect(recoveryPublication.published()).toEqual(workspace(8, CANDIDATE_AT_REVISION_8.files));
  });

  /**
   * ⛔ NO CONFLICT VIEW MAY OFFER ONLY `reload`. Reload adopts the published folder and discards the
   * pending candidate, so a `conflict` whose single action is `reload` tells the user their edit is
   * unpublishable. Every conflict must carry either a single-use confirmation (overwrite) or the
   * recovery actions.
   */
  test('every conflict view offers a way forward that is not a discard', async () => {
    const createSession = requireFunction<CreateAtomicSaveSession>(
      'createProfileFolderAtomicSaveSession',
    );
    const publication = publicationDouble(EXTERNAL_WITH_SAME_REVISION);
    const session = await createSession({
      loaded: BASELINE,
      publication: publication.port,
      digest,
      createStageId: stageIds('conflict-exit-stage', 'conflict-exit-stage-two'),
    });

    const seen: SaveView[] = [];
    const conflicted = await session.save(candidateFiles());
    seen.push(conflicted);
    seen.push(await session.refresh());
    seen.push(await session.refresh());
    // The documented exit, taken AFTER the background reads — the shape the floor host hit.
    seen.push(await session.resolve({
      action: 'overwrite',
      confirmation: conflicted.confirmation!,
    }));

    for (const value of seen) {
      if (value.status !== 'conflict' && value.status !== 'recovery') continue;
      const hasToken = typeof value.confirmation === 'string' && value.confirmation.length > 0;
      const hasRecovery = value.actions.includes('recover');
      expect(
        hasToken || hasRecovery,
        `A ${value.status} view offered no way forward: ${JSON.stringify(value.actions)}`,
      ).toBe(true);
    }
  });

  /**
   * ⛔ A DISPOSED SESSION ANSWERED `saved` TO A SAVE IT NEVER PERFORMED — `currentView` is `saved`
   * whenever the folder last settled, and `save()` returned it verbatim. The caller is told its edit
   * is on disk when nothing was written, which is a lost update with no filesystem involved. The
   * bridge disposes the session on every re-open and on window teardown, so a caller holding a
   * result from before one of those is in exactly this state.
   */
  test('a disposed session refuses rather than reporting a save it did not perform', async () => {
    const createSession = requireFunction<CreateAtomicSaveSession>(
      'createProfileFolderAtomicSaveSession',
    );
    const publication = publicationDouble(BASELINE);
    const session = await createSession({
      loaded: BASELINE,
      publication: publication.port,
      digest,
      createStageId: stageIds('disposed-must-not-stage'),
    });
    expect(session.getView().status).toBe('saved');

    session.dispose();
    publication.clearTrace();

    const saved = await session.save(candidateFiles());
    expect(saved.status).not.toBe('saved');
    expectSafeDiagnostic(saved, 'DESIGNER_PROFILE_FOLDER_STAGE_FAILED');
    const overwritten = await session.resolve({ action: 'overwrite', confirmation: 'anything' });
    expect(overwritten.status).not.toBe('saved');
    // ⛔ The invariant covers READS too: a disposed session cannot write, so it cannot report that
    // the folder is settled on its behalf.
    expect(session.getView().status).not.toBe('saved');
    expect(writeTrace(publication.trace)).toEqual([]);
    expect(publication.published()).toEqual(BASELINE);
  });


  /**
   * ⛔ THE OVERWRITE THAT PUBLISHED NOTHING STILL DISARMED THE LOST-UPDATE GUARD.
   *
   * `overwrite()` cleared `adoptedExternalBaseline` the moment the confirmation matched — before it
   * had inspected the folder and before it had staged anything. Three paths then returned without
   * writing a byte (an uninspectable folder, foreign staging, a folder that moved again), and on
   * every one of them the guard was gone for good. Since `reload()` has already re-based
   * `activeSnapshot` onto the external change, the NEXT `save()` compared equal and committed
   * straight over that external edit — the same lost update 621087c and 8cb77ff were about,
   * reached through the refusal's own exit door. Only a commit that actually published may disarm
   * the guard.
   */
  test('an overwrite that publishes nothing keeps the re-based baseline refused', async () => {
    const createSession = requireFunction<CreateAtomicSaveSession>(
      'createProfileFolderAtomicSaveSession',
    );
    const publication = publicationDouble(EXTERNAL_WITH_SAME_REVISION);
    const session = await createSession({
      loaded: BASELINE,
      publication: publication.port,
      digest,
      createStageId: stageIds('failed-overwrite-must-not-stage', 'later-save-must-not-stage'),
    });

    // The sampler adopts the external change, re-basing the only comparison `save()` has.
    expect((await session.resolve({ action: 'reload' })).active).toEqual(EXTERNAL_WITH_SAME_REVISION);

    const refused = await session.save(candidateFiles());
    expect(refused.status).toBe('conflict');
    const confirmation = refused.confirmation!;
    expect(confirmation).toEqual(expect.any(String));

    // The user takes the documented exit, and the folder cannot be inspected at that instant.
    publication.failNextInspect();
    publication.clearTrace();
    const unpublished = await session.resolve({ action: 'overwrite', confirmation });
    expect(unpublished.status).not.toBe('saved');
    expect(writeTrace(publication.trace)).toEqual([]);
    expect(publication.published()).toEqual(EXTERNAL_WITH_SAME_REVISION);

    // ⛔ Nothing was published, so the candidate is STILL sitting on an abandoned baseline.
    publication.clearTrace();
    const stillRefused = await session.save(candidateFiles());
    expect(stillRefused.status).toBe('conflict');
    expectSafeDiagnostic(stillRefused, 'DESIGNER_PROFILE_FOLDER_SNAPSHOT_STALE');
    expect(writeTrace(publication.trace)).toEqual([]);
    expect(publication.published()).toEqual(EXTERNAL_WITH_SAME_REVISION);
  });

  /**
   * ⛔ RECOVERING SOMEONE ELSE'S STAGE IS NOT THIS SESSION'S SAVE. A recovery view is populated
   * from whatever the staging directory holds, including stages abandoned by other sessions.
   * Clearing the re-based-baseline guard after committing one of those published a revision this
   * session's candidate was never compared against, and the next `save()` then compared equal and
   * clobbered the revision the user had just chosen to recover.
   */
  test('recovering another session\'s stage does not disarm the lost-update guard', async () => {
    const createSession = requireFunction<CreateAtomicSaveSession>(
      'createProfileFolderAtomicSaveSession',
    );
    const foreignCandidate = workspace(8, EXTERNAL_AT_REVISION_8.files);
    const publication = publicationDouble(EXTERNAL_WITH_SAME_REVISION, [Object.freeze({
      id: 'another-sessions-stage',
      expected: cloneSnapshot(EXTERNAL_WITH_SAME_REVISION.snapshot),
      candidate: foreignCandidate,
    })]);
    const session = await createSession({
      loaded: BASELINE,
      publication: publication.port,
      digest,
      createStageId: stageIds('post-recovery-must-not-stage'),
    });

    // Adopting the external folder re-bases the guard, and the abandoned stage is offered.
    const adopted = await session.resolve({ action: 'reload' });
    expect(adopted.status).toBe('recovery');

    const recovered = await session.resolve({ action: 'recover' });
    expect(recovered.status).toBe('saved');
    expect(publication.published()).toEqual(foreignCandidate);

    // ⛔ The user's own candidate was never reconciled with anything that has been published.
    publication.clearTrace();
    const refused = await session.save(candidateFiles());
    expect(refused.status).toBe('conflict');
    expectSafeDiagnostic(refused, 'DESIGNER_PROFILE_FOLDER_SNAPSHOT_STALE');
    expect(writeTrace(publication.trace)).toEqual([]);
    expect(publication.published()).toEqual(foreignCandidate);
  });

  /**
   * ⛔ A CONFLICT VIEW OFFERS NEITHER `recover` NOR `discard`, so a recovery selection must not
   * survive into one. `setConflict` clears it; the uninspectable-folder conflict did not, leaving a
   * stage the user was never shown one `resolve({ action: 'recover' })` away from publication.
   */
  test('an uninspectable conflict drops the recovery selection it no longer offers', async () => {
    const createSession = requireFunction<CreateAtomicSaveSession>(
      'createProfileFolderAtomicSaveSession',
    );
    const publication = publicationDouble(BASELINE, [abandonedStage('unshown-stage')]);
    const session = await createSession({
      loaded: BASELINE,
      publication: publication.port,
      digest,
      createStageId: stageIds('uninspectable-must-not-stage'),
    });
    expect(session.getView().status).toBe('recovery');

    publication.failNextInspect();
    const uninspectable = await session.save(candidateFiles());
    expect(uninspectable.status).toBe('conflict');
    expect(uninspectable.actions).not.toContain('recover');

    publication.clearTrace();
    const recovered = await session.resolve({ action: 'recover' });
    expect(recovered.status).not.toBe('saved');
    expectSafeDiagnostic(recovered, 'DESIGNER_PROFILE_FOLDER_RECOVERY_STALE');
    expect(publication.trace.some(event => event.startsWith('commit:'))).toBe(false);
    expect(publication.published()).toEqual(BASELINE);
  });

  /**
   * ⛔ STAGE IDS ARE RANDOM, SO SELECTING `ordered[0]` BY ID SELECTED BY COIN FLIP. With a stale
   * stage left over from an older baseline alongside the one that is actually recoverable, the id
   * ordering offered the dead stage and the user's recoverable work could not be reached.
   */
  test('recovery offers the newest staged revision, not the lowest stage id', async () => {
    const createSession = requireFunction<CreateAtomicSaveSession>(
      'createProfileFolderAtomicSaveSession',
    );
    const recoverableCandidate = workspace(9, CANDIDATE_AT_REVISION_8.files);
    const publication = publicationDouble(EXTERNAL_AT_REVISION_8, [
      Object.freeze({
        id: 'aaa-stale-stage',
        expected: cloneSnapshot(BASELINE.snapshot),
        candidate: cloneWorkspace(CANDIDATE_AT_REVISION_8),
      }),
      Object.freeze({
        id: 'zzz-recoverable-stage',
        expected: cloneSnapshot(EXTERNAL_AT_REVISION_8.snapshot),
        candidate: recoverableCandidate,
      }),
    ]);
    const session = await createSession({
      loaded: EXTERNAL_AT_REVISION_8,
      publication: publication.port,
      digest,
      createStageId: stageIds('ordering-must-not-stage'),
    });
    expect(session.getView().status).toBe('recovery');

    publication.clearTrace();
    const recovered = await session.resolve({ action: 'recover' });
    expect(publication.trace.filter(event => event.startsWith('commit:'))).toEqual([
      'commit:zzz-recoverable-stage:9',
    ]);
    expect(publication.published()).toEqual(recoverableCandidate);
    expect(recovered.status).toBe('recovery');
    expect(publication.staging().map(value => value.id)).toEqual(['aaa-stale-stage']);
  });

  /**
   * ⛔ `retry-save` IS THE WRONG ANSWER TO A DETERMINISTIC CANDIDATE DEFECT. A candidate missing
   * `designer.yaml` — or carrying an invalid member path — can never be staged, however often it
   * is re-sent, and collapsing it into the generic stage failure hid the one correction that fixes
   * it behind an instruction to try again.
   */
  test('a candidate the folder contract rejects is reported as the defect it is', async () => {
    const createSession = requireFunction<CreateAtomicSaveSession>(
      'createProfileFolderAtomicSaveSession',
    );
    const publication = publicationDouble(BASELINE);
    const session = await createSession({
      loaded: BASELINE,
      publication: publication.port,
      digest,
      createStageId: stageIds('invalid-candidate-must-not-stage'),
    });
    publication.clearTrace();

    const withoutDesigner = await session.save(
      candidateFiles().filter(file => file.path !== 'designer.yaml'),
    );
    expect(withoutDesigner.status).not.toBe('saved');
    expect(withoutDesigner.diagnostics.map(value => value.code)).toEqual([
      'DESIGNER_PROFILE_FOLDER_MEMBER_MISSING',
    ]);
    expect(withoutDesigner.diagnostics[0]!.safeDetails.action).toBe('add-required-profile-member');

    const invalidPath = await session.save([
      ...candidateFiles(),
      { path: '../escape.yaml', bytes: encoder.encode('x'), hash: BASELINE.files[0]!.hash },
    ]);
    expect(invalidPath.status).not.toBe('saved');
    expect(invalidPath.diagnostics.map(value => value.code)).toEqual([
      'DESIGNER_PROFILE_FOLDER_MEMBER_INVALID',
    ]);
    expect(JSON.stringify(invalidPath.diagnostics)).not.toContain('escape.yaml');
    expect(writeTrace(publication.trace)).toEqual([]);
    expect(publication.published()).toEqual(BASELINE);
  });

  /**
   * ⛔ THE DEGRADED-DIGEST HOST (VS Code 1.74 / Node 16 — no `globalThis.crypto.subtle`), where
   * `defaultProfileFolderDigest()` returns `undefined`. A session that cannot hash cannot establish
   * whether the folder moved, so it must REFUSE. The failure mode this guards is the one that would
   * look identical to the lost update above: an absent hash compared against an absent hash passes.
   */
  test('a session that cannot hash refuses every save instead of accepting one', async () => {
    const createSession = requireFunction<CreateAtomicSaveSession>(
      'createProfileFolderAtomicSaveSession',
    );
    const unavailableDigest = (async () => {
      throw new Error('crypto.subtle is unavailable on this host');
    }) as unknown as (algorithm: 'SHA-256', bytes: Uint8Array) => Promise<ArrayBuffer>;
    const publication = publicationDouble(BASELINE);
    const session = await createSession({
      loaded: BASELINE,
      publication: publication.port,
      digest: unavailableDigest,
      createStageId: stageIds('degraded-digest-must-not-stage'),
    });

    // Even the opening inspection cannot be trusted, so the session never sits in `saved`.
    expect(session.getView().status).not.toBe('saved');
    publication.clearTrace();

    const saved = await session.save(candidateFiles());
    expect(saved.status).not.toBe('saved');
    expect(writeTrace(publication.trace)).toEqual([]);
    expect(publication.published()).toEqual(BASELINE);

    // A conflict raised without a usable hash must not become a save through the overwrite door.
    if (typeof saved.confirmation === 'string') {
      const overwritten = await session.resolve({
        action: 'overwrite',
        confirmation: saved.confirmation,
      });
      expect(overwritten.status).not.toBe('saved');
    }
    expect(writeTrace(publication.trace)).toEqual([]);
    expect(publication.published()).toEqual(BASELINE);
  });
});

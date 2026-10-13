export interface ReleaseCandidateInputs {
  readonly vsix: string | URL;
  readonly dependencyLock: string | URL;
}

export interface ReleaseCandidate {
  readonly artefactSha256: string;
  readonly dependencyLockSha256: string;
  readonly releaseCohort: {
    readonly components: Readonly<Record<string, string>>;
    readonly protocols: Readonly<Record<string, string>>;
    readonly bomHash: string;
  };
}

export const HOST_CANDIDATE_MARKER: 'BWD_SMOKE_CANDIDATE_OK';
export function readReleaseCandidate(inputs: ReleaseCandidateInputs): Promise<ReleaseCandidate>;
export function retainMeasuredCandidate(inputs: ReleaseCandidateInputs, candidate: ReleaseCandidate): Promise<void>;

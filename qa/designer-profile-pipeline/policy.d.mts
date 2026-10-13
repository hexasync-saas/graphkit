export interface PipelinePolicy {
  schemaVersion:number;
  policyVersion:number;
  requiredChecks:readonly string[];
  requiredArtifacts:readonly string[];
  artifactConsumers:readonly string[];
  profileCeilings:Readonly<Record<string,number>>;
}
export type VisualAdapter = 'vue'|'react'|'vanilla';
export type VisualEngine = 'chromium';
export type VisualCorpusCase =
 'story-1.15/projecting-node-regions'|'story-1.15/projecting-connection-regions';
export interface VisualImageIdentity { uri:string; sha256:`sha256:${string}` }
export interface VisualEnvironment {
 engine:VisualEngine; browserBuildSha256:`sha256:${string}`; platform:'linux';
 linuxEnvironmentSha256:`sha256:${string}`; fontBundleSha256:`sha256:${string}`;
 deviceScaleFactor:1; viewport:{width:1280;height:800}; clock:string;
 animations:'disabled'; reducedMotion:'reduce';
}
export interface VisualReleasePolicy {
 adapters:readonly VisualAdapter[]; blockingEngine:'chromium';
 comparison:{threshold:number;maxDiffPixels?:number;maxDiffPixelRatio?:number};
 assertions:readonly string[];
 masks:readonly {selector:string;reason:string;unstablePaint:string;coveredRegionKinds:readonly string[]}[];
}
export interface VisualRasterEvidence {
 adapter:VisualAdapter; corpusCaseId:VisualCorpusCase; engine:VisualEngine; baselineId?:`sha256:${string}`;
 status:'measured'|'unavailable'|'failed'; expectedImage?:VisualImageIdentity;
 actualImage?:VisualImageIdentity; diffImage?:VisualImageIdentity;
 comparison?:'matched'|'mismatched'; provenance?:'qualification-run'|'deliberate-visible-regression'; reason?:string;
}
export interface VisualBaselineStore {
 engine:VisualEngine;cohortSha256:`sha256:${string}`;corpusSha256:`sha256:${string}`;
 cells:readonly {adapter:VisualAdapter;corpusCaseId:VisualCorpusCase;image:VisualImageIdentity}[];
}
export interface VisualReviewDecision {
 role:'feature-owner'|'visual-accessibility-reviewer'; reviewerId:string;
 decision:'approved'|'rejected'; decidedAt:string;adapter:VisualAdapter;corpusCaseId:VisualCorpusCase;
 beforeSha256:`sha256:${string}`;afterSha256:`sha256:${string}`;
 releaseBomSha256:`sha256:${string}`;correctedCorpusSha256:`sha256:${string}`;
}
export interface VisualReleaseInput {
 lane:'per-change'|'release-qualification';
 cohort:{releaseBomSha256:`sha256:${string}`;correctedCorpusSha256:`sha256:${string}`};
 policy:VisualReleasePolicy; environments:Readonly<Partial<Record<VisualEngine,VisualEnvironment>>>;
 baselines:Readonly<Partial<Record<VisualEngine,VisualBaselineStore>>>;
 qualifications:readonly VisualRasterEvidence[];
 now?:number;
 baselineUpdate?:{
  engine:VisualEngine;adapter:VisualAdapter;corpusCaseId:VisualCorpusCase;
  before:VisualImageIdentity;after:VisualImageIdentity;capturedActual:VisualImageIdentity;
  environment:VisualEnvironment;cohort:VisualReleaseInput['cohort'];
  previousPolicy:VisualReleasePolicy;proposedPolicy:VisualReleasePolicy;reviews:readonly VisualReviewDecision[];
 };
}
export interface VisualAdmissionFailure {
 code:string;adapter?:VisualAdapter;engine?:VisualEngine;corpusCaseId?:string;imageDiff?:VisualImageIdentity;
}
export interface VisualReleaseDecision {pass:boolean;failures:readonly VisualAdmissionFailure[]}
export function evaluateVisualReleaseAdmission(input:VisualReleaseInput):VisualReleaseDecision;
export interface GateCheck { id:string; status:string }
export interface ArtifactMeasurement {
  id:string;
  unit:'bytes';
  status:string;
  samples:readonly number[];
}
export interface ConsumerProof {
  id:string;
  clickedNodeIdentity?:string;
  status:string;
  interaction?:string;
  browser?:{version?:string;executable?:string};
  evidence?:{path?:string;sha256?:string};
}
export interface ConsumerQualification {
  schemaVersion:number;
  consumers:readonly ConsumerProof[];
  failures:readonly string[];
  inputHashes:Readonly<Record<string,string>>;
  browserPass?:{
    engine?:string;
    launches?:number;
    version?:string;
    executable?:string;
  };
}
export interface DeveloperGateReport {
  schemaVersion:number;
  checks:readonly GateCheck[];
  metadata?:Readonly<Record<string,unknown>>;
  artifacts?:{
    measurements?:readonly ArtifactMeasurement[];
    metadata?:{qualification?:ConsumerQualification};
  };
}
export interface DeveloperGateEvaluation {
  pass:boolean;
  failures:string[];
  artifactBytes:Readonly<Record<string,number>>;
}
export function evaluateDeveloperGate(
  report:DeveloperGateReport,
  options?:{policy?:PipelinePolicy},
):DeveloperGateEvaluation;

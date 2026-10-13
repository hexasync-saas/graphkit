import limits from './limits.json' with { type: 'json' };

const evidencePath = value => typeof value === 'string' && value.trim() !== ''
  && !value.startsWith('/') && !value.includes('\\') && !value.includes(':')
  && !value.split('/').includes('..');

/**
 * Evaluate only deterministic developer-owned checks.
 * Performance, calibration, retained observations and external compatibility evidence
 * deliberately have no input to this verdict.
 */
export const evaluateDeveloperGate = (report, { policy = limits } = {}) => {
  const failures = [];
  const artifactBytes = {};
  if (report?.schemaVersion !== 2) failures.push('Unsupported or missing deterministic developer-gate schema.');

  const checks = Array.isArray(report?.checks) ? report.checks : [];
  for (const id of policy.requiredChecks) {
    const matches = checks.filter(check => check.id === id);
    if (matches.length !== 1 || matches[0].status !== 'passed') {
      failures.push(`${id}: deterministic check missing, failed, or duplicated.`);
    }
  }
  for (const check of checks) {
    if (!policy.requiredChecks.includes(check.id)) failures.push(`${check.id}: unexpected developer-gate check.`);
  }

  const measurements = report?.artifacts?.measurements;
  if (!Array.isArray(measurements)) failures.push('Artifact/package measurements are required.');
  else {
    for (const id of policy.requiredArtifacts) {
      const matches = measurements.filter(measurement => measurement.id === id);
      const measurement = matches[0];
      if (matches.length !== 1 || measurement?.status !== 'measured'
        || measurement.unit !== 'bytes' || !Array.isArray(measurement.samples)
        || measurement.samples.length !== 1 || !Number.isSafeInteger(measurement.samples[0])
        || measurement.samples[0] <= 0) {
        failures.push(`${id}: one positive safe-integer descriptive artifact byte observation is required.`);
      } else {
        artifactBytes[id] = measurement.samples[0];
      }
    }
  }

  const qualification = report?.artifacts?.metadata?.qualification;
  if (qualification?.schemaVersion !== 1 || !Array.isArray(qualification.consumers)
    || !Array.isArray(qualification.failures)) {
    failures.push('Actual clean packed/extracted consumer qualification is required.');
  } else {
    failures.push(...qualification.failures);
    if (!qualification.inputHashes || typeof qualification.inputHashes !== 'object'
      || Array.isArray(qualification.inputHashes) || Object.keys(qualification.inputHashes).length === 0
      || Object.entries(qualification.inputHashes).some(([path, sha256]) =>
        !evidencePath(path) || !/^[a-f0-9]{64}$/u.test(sha256))) {
      failures.push('Actual consumed package/runtime/asset input identities are required.');
    }
    for (const id of policy.artifactConsumers) {
      const matches = qualification.consumers.filter(consumer => consumer.id === id);
      const consumer = matches[0];
      if (matches.length !== 1 || consumer?.status !== 'passed'
        || !evidencePath(consumer?.evidence?.path)
        || !/^sha256:[a-f0-9]{64}$/u.test(consumer?.evidence?.sha256 ?? '')) {
        failures.push(`${id}: actual clean consumer proof missing, failed, or duplicated.`);
      }
    }
    if (qualification.browserPass?.engine !== 'chromium'
      || qualification.browserPass?.launches !== 1
      || !qualification.browserPass?.version
      || !qualification.browserPass?.executable) {
      failures.push('Exactly one Chromium/Playwright launch is required.');
    }
    const browserConsumers = ['vue-browser', 'react-browser', 'vanilla-browser']
      .map(id => qualification.consumers.find(consumer => consumer.id === id));
    if (browserConsumers.some(consumer => typeof consumer?.interaction !== 'string'
      || consumer.interaction.trim() === ''
      || consumer.interaction !== consumer.clickedNodeIdentity
      || !consumer.browser?.version || !consumer.browser?.executable)) {
      failures.push('One Chromium/Playwright pass must prove the exact clicked renderer-node interaction.');
    } else if (browserConsumers.some(consumer =>
      consumer.browser.executable !== qualification.browserPass?.executable
      || consumer.browser.version !== qualification.browserPass?.version)) {
      failures.push('Browser consumers did not share the one Chromium version and executable.');
    }
  }

  if (report?.metadata?.error) failures.push(report.metadata.error);
  return { pass: failures.length === 0, failures, artifactBytes };
};

const visualAdapters = Object.freeze(['vue', 'react', 'vanilla']);
const visualCorpusCaseIds = Object.freeze([
  'story-1.15/projecting-node-regions',
  'story-1.15/projecting-connection-regions',
]);
const sha256Identity = /^sha256:[a-f0-9]{64}$/u;
const protectedMaskKinds = Object.freeze({
  focus: true, validation: true, security: true, 'data-state': true, label: true, geometry: true,
});

const visualFailure = (code, details = {}) => ({ code, ...details });
const sameJson = (left, right) => JSON.stringify(left) === JSON.stringify(right);
const exactSet = (values, expected) => Array.isArray(values)
  && values.length === expected.length
  && new Set(values).size === expected.length
  && expected.every(value => values.includes(value));
const validImageIdentity = image => image !== null && typeof image === 'object'
  && typeof image.uri === 'string' && image.uri.trim() !== ''
  && sha256Identity.test(image.sha256 ?? '');
const sameImageIdentity = (left, right) => validImageIdentity(left) && validImageIdentity(right)
  && left.uri === right.uri && left.sha256 === right.sha256;

const visualPolicyFailures = (policy, engine) => {
  const failures = [];
  const comparison = policy?.comparison;
  if (!exactSet(policy?.adapters, visualAdapters)
    || policy?.blockingEngine !== 'chromium'
    || comparison?.threshold !== 0.2
    || Object.hasOwn(comparison ?? {}, 'maxDiffPixels')
    || Object.hasOwn(comparison ?? {}, 'maxDiffPixelRatio')) {
    failures.push(visualFailure('VISUAL_COMPARISON_POLICY_RELAXED', { engine }));
  }
  if (!exactSet(policy?.assertions, ['raster-image-diff', 'adapter-corpus-evidence'])) {
    failures.push(visualFailure('VISUAL_ASSERTION_SET_INCOMPLETE', { engine }));
  }
  if (!Array.isArray(policy?.masks)) {
    failures.push(visualFailure('VISUAL_MASK_CONFIGURATION_INVALID', { engine }));
  } else {
    for (const mask of policy.masks) {
      const kinds = mask?.coveredRegionKinds;
      if (typeof mask?.selector !== 'string' || mask.selector.trim() === ''
        || typeof mask?.reason !== 'string' || mask.reason.trim() === ''
        || typeof mask?.unstablePaint !== 'string' || mask.unstablePaint.trim() === ''
        || !Array.isArray(kinds) || kinds.length === 0
        || kinds.some(kind => typeof kind !== 'string' || Object.hasOwn(protectedMaskKinds, kind))) {
        failures.push(visualFailure('VISUAL_MASK_CONFIGURATION_INVALID', { engine }));
        break;
      }
    }
  }
  return failures;
};

const visualEnvironmentValid = (environment, engine) => environment?.engine === engine
  && sha256Identity.test(environment.browserBuildSha256 ?? '')
  && environment.platform === 'linux'
  && sha256Identity.test(environment.linuxEnvironmentSha256 ?? '')
  && sha256Identity.test(environment.fontBundleSha256 ?? '')
  && environment.deviceScaleFactor === 1
  && environment.viewport?.width === 1280
  && environment.viewport?.height === 800
  && typeof environment.clock === 'string'
  && Number.isFinite(Date.parse(environment.clock))
  && environment.animations === 'disabled'
  && environment.reducedMotion === 'reduce';

const baselineUpdatePolicyRelaxed = update => {
  const previous = update?.previousPolicy;
  const proposed = update?.proposedPolicy;
  if (visualPolicyFailures(proposed, update?.engine).length > 0
    || proposed?.comparison?.threshold > previous?.comparison?.threshold
    || !exactSet(proposed?.assertions, previous?.assertions ?? [])
    || !Array.isArray(previous?.masks) || !Array.isArray(proposed?.masks)
    || proposed.masks.length !== previous.masks.length) return true;
  return previous.masks.some((mask, index) => {
    const candidate = proposed.masks[index];
    return candidate?.selector !== mask.selector
      || candidate?.reason !== mask.reason
      || candidate?.unstablePaint !== mask.unstablePaint
      || !sameJson(candidate?.coveredRegionKinds, mask.coveredRegionKinds);
  });
};

/**
 * Pure visual release admission. It never writes a baseline or creates an approval:
 * callers must supply retained raster evidence and independently recorded review decisions.
 */
export const evaluateVisualReleaseAdmission = input => {
  const failures = [];
  const lane = input?.lane;
  const requiredEngines = lane === 'per-change' || lane === 'release-qualification'
    ? ['chromium']
    : [];
  if (requiredEngines.length === 0) {
    return { pass: false, failures: [visualFailure('VISUAL_RELEASE_LANE_INVALID')] };
  }
  const cohort = input?.cohort;
  if (!sha256Identity.test(cohort?.releaseBomSha256 ?? '')
    || !sha256Identity.test(cohort?.correctedCorpusSha256 ?? '')) {
    failures.push(visualFailure('VISUAL_COHORT_INVALID'));
  }
  failures.push(...visualPolicyFailures(input?.policy, 'chromium'));
  const records = Array.isArray(input?.qualifications) ? input.qualifications : [];
  const environmentEngines = input?.environments && typeof input.environments === 'object'
    ? Object.keys(input.environments) : [];
  if (!exactSet(environmentEngines, requiredEngines)) {
    failures.push(visualFailure('VISUAL_ENVIRONMENT_MISMATCH'));
  }
  const baselineEngines = input?.baselines && typeof input.baselines === 'object'
    ? Object.keys(input.baselines) : [];
  if (!exactSet(baselineEngines, requiredEngines)) {
    failures.push(visualFailure('VISUAL_BASELINE_COHORT_MISMATCH'));
  }
  const requiredCellKeys = new Set(requiredEngines.flatMap(engine =>
    visualAdapters.flatMap(adapter =>
      visualCorpusCaseIds.map(corpusCaseId => `${engine}/${adapter}/${corpusCaseId}`))));
  for (const record of records) {
    const key = `${record?.engine}/${record?.adapter}/${record?.corpusCaseId}`;
    if (!requiredCellKeys.has(key)) {
      failures.push(visualFailure('VISUAL_ADAPTER_EVIDENCE_UNEXPECTED', {
        engine: record?.engine, adapter: record?.adapter, corpusCaseId: record?.corpusCaseId,
      }));
    }
  }
  for (const engine of requiredEngines) {
    const environment = input?.environments?.[engine];
    if (!visualEnvironmentValid(environment, engine)) {
      failures.push(visualFailure('VISUAL_ENVIRONMENT_MISMATCH', { engine }));
    }
    const baseline = input?.baselines?.[engine];
    const baselineValid = baseline?.engine === engine
      && baseline?.cohortSha256 === cohort?.releaseBomSha256
      && baseline?.corpusSha256 === cohort?.correctedCorpusSha256
      && Array.isArray(baseline?.cells);
    if (baselineValid) {
      const expectedBaselineCells = visualAdapters.flatMap(adapter =>
        visualCorpusCaseIds.map(corpusCaseId => `${adapter}/${corpusCaseId}`)).sort();
      const actualBaselineCells = baseline.cells.map(cell =>
        `${cell?.adapter}/${cell?.corpusCaseId}`).sort();
      if (JSON.stringify(actualBaselineCells) !== JSON.stringify(expectedBaselineCells)) {
        failures.push(visualFailure('VISUAL_BASELINE_COHORT_MISMATCH', { engine }));
      }
    }
    if (!baselineValid) {
      failures.push(visualFailure('VISUAL_BASELINE_COHORT_MISMATCH', { engine }));
    }
    for (const adapter of visualAdapters) {
      for (const corpusCaseId of visualCorpusCaseIds) {
        const cells = baselineValid ? baseline.cells.filter(cell => cell?.adapter === adapter
          && cell?.corpusCaseId === corpusCaseId && validImageIdentity(cell?.image)) : [];
        if (cells.length !== 1) {
          failures.push(visualFailure('VISUAL_BASELINE_COHORT_MISMATCH', { adapter, engine, corpusCaseId }));
        }
        const matches = records.filter(record => record?.engine === engine
          && record?.adapter === adapter && record?.corpusCaseId === corpusCaseId);
        if (matches.length === 0) {
          failures.push(visualFailure('VISUAL_ADAPTER_EVIDENCE_MISSING', { adapter, engine, corpusCaseId }));
          continue;
        }
        if (matches.length !== 1) {
          failures.push(visualFailure('VISUAL_ADAPTER_EVIDENCE_DUPLICATE', { adapter, engine, corpusCaseId }));
          continue;
        }
        const record = matches[0];
        const baselineImage = cells[0]?.image;
        if (!sameImageIdentity(record.expectedImage, baselineImage)
          || record.baselineId !== baselineImage?.sha256) {
          failures.push(visualFailure('VISUAL_BASELINE_ENGINE_MISMATCH', { adapter, engine, corpusCaseId }));
        }
        if (record.status === 'unavailable') {
          failures.push(visualFailure('VISUAL_QUALIFICATION_UNAVAILABLE', { adapter, engine, corpusCaseId }));
          continue;
        }
        const evidenceValid = validImageIdentity(record.actualImage)
          && (record.provenance === 'qualification-run'
            || record.provenance === 'deliberate-visible-regression');
        if (!evidenceValid) {
          failures.push(visualFailure('VISUAL_RASTER_EVIDENCE_STALE', { adapter, engine, corpusCaseId }));
        }
        if (record.status === 'failed' || record.comparison === 'mismatched') {
          failures.push(visualFailure('VISUAL_RASTER_REGRESSION', {
            adapter, engine, corpusCaseId,
            ...(validImageIdentity(record.diffImage) ? { imageDiff: record.diffImage } : {}),
          }));
        } else if (record.status !== 'measured' || record.comparison !== 'matched') {
          failures.push(visualFailure('VISUAL_RASTER_EVIDENCE_STALE', { adapter, engine, corpusCaseId }));
        }
      }
    }
  }
  const update = input?.baselineUpdate;
  if (update !== undefined) {
    const updateDetails = {
      adapter: update?.adapter, engine: update?.engine, corpusCaseId: update?.corpusCaseId,
    };
    const store = requiredEngines.includes(update?.engine) ? input?.baselines?.[update.engine] : undefined;
    const cells = Array.isArray(store?.cells) ? store.cells.filter(cell => cell?.adapter === update?.adapter
      && cell?.corpusCaseId === update?.corpusCaseId) : [];
    const captured = records.filter(record => record?.engine === update?.engine
      && record?.adapter === update?.adapter && record?.corpusCaseId === update?.corpusCaseId);
    const beforeValid = validImageIdentity(update?.before);
    const afterValid = validImageIdentity(update?.after);
    const capturedActualValid = validImageIdentity(update?.capturedActual);
    if (!visualAdapters.includes(update?.adapter)
      || !visualCorpusCaseIds.includes(update?.corpusCaseId)
      || cells.length !== 1 || update?.after?.sha256 !== cells[0]?.image?.sha256
      || !beforeValid || !afterValid || !capturedActualValid
      || update?.before?.sha256 === update?.after?.sha256
      || update?.after?.sha256 !== update?.capturedActual?.sha256
      || captured.length !== 1 || !sameImageIdentity(captured[0]?.actualImage, update?.capturedActual)
      || !sameJson(update?.environment, input?.environments?.[update?.engine])
      || !sameJson(update?.cohort, cohort)
      || !sameJson(update?.previousPolicy, input?.policy)) {
      failures.push(visualFailure('BASELINE_UPDATE_BINDING_INVALID', updateDetails));
    }
    if (baselineUpdatePolicyRelaxed(update)) {
      failures.push(visualFailure('BASELINE_UPDATE_POLICY_RELAXED', updateDetails));
    }
    const reviews = Array.isArray(update?.reviews) ? update.reviews : [];
    const decisionDeadline = Number.isFinite(input?.now) ? input.now : Date.now();
    const requiredRoles = ['feature-owner', 'visual-accessibility-reviewer'];
    const approvalsValid = beforeValid && afterValid && requiredRoles.every(role => {
      const matches = reviews.filter(review => review?.role === role);
      if (matches.length !== 1) return false;
      const review = matches[0];
      const decisionTime = typeof review.decidedAt === 'string' ? Date.parse(review.decidedAt) : Number.NaN;
      return review.decision === 'approved'
        && typeof review.reviewerId === 'string' && review.reviewerId.trim() !== ''
        && Number.isFinite(decisionTime) && decisionTime <= decisionDeadline
        && review.adapter === update?.adapter
        && review.corpusCaseId === update?.corpusCaseId
        && review.beforeSha256 === update?.before?.sha256
        && review.afterSha256 === update?.after?.sha256
        && review.releaseBomSha256 === update?.cohort?.releaseBomSha256
        && review.correctedCorpusSha256 === update?.cohort?.correctedCorpusSha256;
    });
    if (!approvalsValid) {
      failures.push(visualFailure('BASELINE_UPDATE_APPROVAL_MISSING', updateDetails));
    }
  }
  return { pass: failures.length === 0, failures };
};

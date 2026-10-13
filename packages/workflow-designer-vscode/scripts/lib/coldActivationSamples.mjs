/**
 * COLD ACTIVATION AS A DISTRIBUTION — AD-38 §2's cold budget, aggregated over N host launches.
 *
 * ⛔ WHY THIS MODULE EXISTS. Every host evidence row used to report cold activation as a `p95`
 * computed from `sampleCount: 1`. A p95 over one sample is that sample, with a statistic's name
 * painted on it. The consequence was measurable rather than theoretical: across four runs of the
 * unchanged launcher the remote host's cold figure read 2218, 836, 429, 1588 and 2180 ms — a 5x
 * spread — so the release gate's pass/fail was being decided by whichever number the last run drew.
 *
 * ⛔ THE CONSTRAINT THAT SHAPES EVERYTHING HERE: a given extension can be activated only ONCE per
 * extension-host process. `vscode.extensions.getExtension(id).activate()` resolves from cache on
 * every later call, which is exactly what the WARM samples measure. A second COLD sample therefore
 * requires a second host PROCESS — there is no in-process way to take one, and re-calling
 * `activate()` nineteen more times would measure the warm path and label it cold (the three smokes
 * say so in their own docblocks, and they are right).
 *
 * ⛔ SO THE SAMPLING LOOP IS THE LAUNCHER, NOT THE SMOKE. `scripts/lib/retainHostSmoke.mjs` runs the
 * whole launcher child N times. Each child does what it always did — an ISOLATED control host that
 * times the empty probe, then a fresh host that times our cold activation — so each run yields ONE
 * cold sample and ONE baseline measured minutes apart from nobody else's, on the same machine, under
 * the same load. The pairing is per-run and is preserved sample by sample below; it is what makes
 * `cold - baseline` mean anything, because both terms drift together with machine load (the remote
 * host's own baseline has been observed at 98 ms and at 116 ms in runs five minutes apart).
 *
 * ⚠️ ALTERNATIVES CONSIDERED AND REJECTED.
 *  - Re-activating in-process: measures the warm path. Not a cold sample at all.
 *  - One host process, N extensions (N copies of the VSIX under N ids): only the FIRST activation of
 *    a session pays the host bootstrap, so samples 2..N are a different population from sample 1 —
 *    and the bootstrap is the entire reason the baseline exists.
 *  - Treating the existing per-version evidence rows (floor + stable) as a 2-sample distribution:
 *    they are different HOSTS, not repeats of one. Pooling them would hide a regression that only
 *    one host build shows.
 *  - Dropping outliers: not done. No sample is discarded, trimmed or winsorised anywhere in this
 *    module. A rule that deletes the slowest observation is a rule that deletes the regression.
 *
 * ⛔ WHICH STATISTIC ENFORCES, AND WHY: the p95 of the MARGINAL series (`cold_i - baseline_i`,
 * paired within run i), compared against the unchanged 300 ms cap.
 *
 *  - It is the MARGINAL series, not the raw one, because raw cold is dominated by a host bootstrap
 *    no extension can avoid (an empty two-line extension costs 105-244 ms cold across these hosts, and
 *    far more on a host crowded with other extensions). That correction is unchanged.
 *  - It is PAIRED per run, not p95(cold) - p95(baseline) or p95(cold) - median(baseline), because
 *    the two terms covary with machine load. Subtracting order statistics drawn from different runs
 *    manufactures a difference that no run ever observed.
 *  - It is the p95 rather than the median or the mean because a latency budget is a promise about
 *    the bad case. A median gate would let one run in three breach the cap forever, which is exactly
 *    "averaging a real regression away".
 *  - It is computed by LINEAR INTERPOLATION between order statistics (the R-7 / PERCENTILE.INC
 *    definition), not by nearest-rank. At any n below 21 the nearest-rank p95 collapses onto the
 *    MAXIMUM, which would hand the verdict to a single worst sample outright. Interpolated at the
 *    default n = 9 the p95 sits at rank 8.6 of 9, i.e. 60 % of the largest sample plus 40 % of the
 *    second largest — still deliberately tail-weighted, as a budget should be, but no longer a
 *    one-sample decision.
 *  - And it is never the ONLY number on the record. Every sample, its paired baseline and its
 *    marginal value are retained, and min/median/p95/max are published for all three series, so a
 *    breach can always be read as "one aberrant run" or "the whole distribution moved" by looking at
 *    the record. `coldOverrunMessage` puts the median in the failure text for that reason: a gate
 *    whose verdict cannot be attributed is a gate nobody trusts, and an outlier that decides a
 *    verdict must at least decide it in public.
 */

/**
 * ⛔ A FLOOR, NOT A DEFAULT. Below five runs the upper order statistics are noise about noise; the
 * aggregate is rejected rather than computed, because a 2-sample "p95" is the defect this module was
 * written to remove and it must not be reachable by setting an environment variable.
 */
export const MINIMUM_COLD_SAMPLES = 5;

/**
 * NINE, chosen against measured runtime rather than taste. One paired run (isolated control host +
 * measurement host) costs ~10 s on the desktop floor, ~15 s on desktop stable, ~10 s on the web host
 * and ~34 s on the remote `serve-web` host. Nine runs of all four hosts is ~10 min of wall clock
 * against ~1.1 min before, which a release gate can afford; it is also the smallest odd n at which
 * the interpolated p95 is not simply the maximum sample (see the docblock above), and it gives an
 * unambiguous middle sample for the median.
 */
export const DEFAULT_COLD_SAMPLES = 9;

export const COLD_SAMPLES_ENV = 'BWD_COLD_SAMPLES';

/** Resolve N from the environment, refusing anything that would recreate the one-sample "p95". */
export const resolveColdSampleCount = (env = process.env) => {
  const raw = env?.[COLD_SAMPLES_ENV];
  if (raw === undefined || raw === null || raw === '') return DEFAULT_COLD_SAMPLES;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < MINIMUM_COLD_SAMPLES) {
    throw new Error(
      `${COLD_SAMPLES_ENV}=${JSON.stringify(raw)} is not an integer of at least ${MINIMUM_COLD_SAMPLES}. `
      + 'Cold activation is sampled once per host process and a p95 below that many samples is not a '
      + 'distribution.',
    );
  }
  return parsed;
};

const round = (value) => Number(value.toFixed(3));

const isFiniteNumber = (value) => typeof value === 'number' && Number.isFinite(value);

/**
 * The R-7 / PERCENTILE.INC quantile: interpolate between the two order statistics the rank falls
 * between. See the docblock for why nearest-rank is wrong at these sample counts.
 */
export const percentile = (values, fraction) => {
  if (!Array.isArray(values) || values.length === 0) return null;
  const sorted = [...values].sort((left, right) => left - right);
  if (sorted.length === 1) return round(sorted[0]);
  const rank = fraction * (sorted.length - 1);
  const low = Math.floor(rank);
  const high = Math.ceil(rank);
  if (low === high) return round(sorted[low]);
  return round(sorted[low] + (sorted[high] - sorted[low]) * (rank - low));
};

/** min / median / p95 / max for one series. All four are published; one of them enforces. */
export const summarizeSeries = (values) => {
  if (!Array.isArray(values) || values.length === 0) return null;
  const sorted = [...values].sort((left, right) => left - right);
  return {
    min: round(sorted[0]),
    median: percentile(sorted, 0.5),
    p95: percentile(sorted, 0.95),
    max: round(sorted[sorted.length - 1]),
  };
};

/**
 * Aggregate N per-run observations into one cold record plus one aggregate baseline record.
 *
 * `runs` is `[{ cold, baseline }, ...]` in run order, where `cold` is the single-sample cold block a
 * smoke printed and `baseline` is the ISOLATED control run's `hostBaselineMilliseconds` from the
 * SAME run. Never throws: a run that failed to measure is recorded as unmeasured and the evaluator
 * in `scripts/lib/activationBudget.mjs` turns that into a failure. An unmeasured baseline is never
 * a zero, here or anywhere else.
 */
export const aggregateColdActivation = (runs, { capMilliseconds = 300 } = {}) => {
  const samples = runs.map((entry, index) => {
    const cold = entry?.cold;
    const baseline = entry?.baseline;
    /**
     * ⚠️ `milliseconds`, with `p95` accepted only as the legacy spelling. A smoke measures ONE cold
     * sample per host process and used to label it `p95`; that name is the defect this module exists
     * to remove, and reading both keeps a half-upgraded harness from silently reporting `null`.
     */
    const raw = isFiniteNumber(cold?.milliseconds) ? cold.milliseconds : cold?.p95;
    const coldMilliseconds = isFiniteNumber(raw) ? round(raw) : null;
    const coldMeasured = cold?.measured === true && coldMilliseconds !== null;
    const baselineMeasured = baseline?.measured === true
      && baseline?.isolated === true
      && isFiniteNumber(baseline?.milliseconds)
      && baseline.milliseconds >= 0;
    const baselineMilliseconds = baselineMeasured ? round(baseline.milliseconds) : null;
    return {
      run: index + 1,
      measured: coldMeasured && baselineMeasured,
      coldMilliseconds,
      baselineMilliseconds,
      // ⛔ PAIRED WITHIN THE RUN. Both terms move with machine load; crossing runs invents a number.
      marginalMilliseconds: coldMeasured && baselineMeasured
        ? round(coldMilliseconds - baselineMilliseconds)
        : null,
      baselineIsolated: baseline?.isolated === true,
      baselineReason: baselineMeasured ? null : (baseline?.reason ?? (
        baseline?.isolated === true ? 'the control run recorded no baseline' : 'the control host was not isolated'
      )),
      coldReason: coldMeasured ? null : 'cold activation was not observed (the extension was already active)',
    };
  });

  const usable = samples.filter(sample => sample.measured === true);
  const measured = samples.length >= MINIMUM_COLD_SAMPLES && usable.length === samples.length;

  const rawMilliseconds = summarizeSeries(usable.map(sample => sample.coldMilliseconds));
  const baselineSeries = summarizeSeries(usable.map(sample => sample.baselineMilliseconds));
  const marginalMilliseconds = summarizeSeries(usable.map(sample => sample.marginalMilliseconds));

  const unmeasuredReasons = samples
    .filter(sample => sample.measured !== true)
    .map(sample => `run ${sample.run}: ${sample.coldReason ?? sample.baselineReason}`);

  const cold = {
    measured,
    sampleCount: samples.length,
    usableSampleCount: usable.length,
    minimumSampleCount: MINIMUM_COLD_SAMPLES,
    /**
     * ⚠️ `p95` IS THE MARGINAL p95 — the statistic that enforces — so that nothing reading this record
     * can enforce the cap on a number that is not the one the gate used. Raw cold keeps its own
     * summary one key down, where it is auditable but decides nothing.
     */
    p95: marginalMilliseconds?.p95 ?? null,
    enforces: 'marginalMilliseconds.p95',
    capMilliseconds,
    rawMilliseconds,
    baselineMilliseconds: baselineSeries,
    marginalMilliseconds,
    samples,
    unmeasuredReasons,
  };

  /**
   * ⛔ THE TOP-LEVEL BASELINE STAYS A MEASUREMENT, AND STAYS REQUIRED. It is now the aggregate of the
   * N isolated control runs; `measured` is true only when EVERY run produced an isolated baseline, so
   * a harness that stopped loading the probe on one run in nine still fails rather than quietly
   * averaging over the gap. An absent baseline is not a zero.
   */
  const everyBaselineMeasured = samples.length > 0
    && samples.every(sample => sample.baselineMilliseconds !== null && sample.baselineIsolated === true);
  const hostBaselineMilliseconds = {
    measured: everyBaselineMeasured,
    isolated: samples.length > 0 && samples.every(sample => sample.baselineIsolated === true),
    extensionId: runs.find(entry => entry?.baseline?.extensionId)?.baseline?.extensionId ?? null,
    // The MEDIAN of the control runs, reported so the record carries one representative number; the
    // cap is NOT enforced against it — the paired per-sample subtraction above is what enforces.
    milliseconds: everyBaselineMeasured ? baselineSeries.median : null,
    sampleCount: samples.length,
    samples: samples.map(sample => ({ run: sample.run, milliseconds: sample.baselineMilliseconds })),
    distribution: baselineSeries,
    vscodeVersion: runs.find(entry => entry?.baseline?.vscodeVersion)?.baseline?.vscodeVersion ?? null,
    reason: everyBaselineMeasured
      ? null
      : `one or more control runs did not produce an isolated baseline: ${
        samples.filter(sample => sample.baselineMilliseconds === null || sample.baselineIsolated !== true)
          .map(sample => `run ${sample.run} (${sample.baselineReason})`).join('; ')}`,
  };

  return { cold, hostBaselineMilliseconds };
};

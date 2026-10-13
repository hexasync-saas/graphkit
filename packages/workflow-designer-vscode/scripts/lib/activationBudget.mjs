/**
 * AD-38 §2's activation budget, as a pure function over a host evidence row.
 *
 * ⛔ EXTRACTED SO IT CAN BE TESTED, exactly as `lib/releaseEnvironments.mjs` was. Three launchers
 * carried three copies of this decision and none of them was reachable without building a VSIX and
 * starting a real editor, so the rules that decide a release — what an unmeasured baseline means,
 * what an absent `cold` means — were exercised by nothing that runs on a pull request.
 *
 * ⛔ THE COLD CAP IS ENFORCED ON THE MARGINAL COST, `cold - hostBaseline`, and that is a correction
 * to the METRIC rather than a relaxation of the cap. The cap itself is still 300 ms. A control
 * extension of two lines and no imports costs 105-244 ms cold across these hosts
 * (`test-harness/host-baseline-extension/README.md`), because `activate()` is charged the host's
 * whole bootstrap; the raw number therefore cannot distinguish a 345 KB extension from a 2.35 MB one
 * on that host, and it is the difference that the extension's own code decides.
 *
 * ⛔ THE BASELINE COMES FROM A SEPARATE, ISOLATED HOST LAUNCH — the extension under test absent
 * entirely — and `scripts/vscode-baseline-smoke.cjs` records the measurement proving an in-run probe
 * cannot do the job. `isolated !== true` is a failure here for that reason.
 *
 * ⛔ COLD IS A DISTRIBUTION NOW, AND THE STATISTIC THAT ENFORCES IS THE p95 OF THE PAIRED MARGINAL
 * SERIES. Every host row used to carry a `cold.p95` computed from `sampleCount: 1` — a p95 over one
 * sample is that sample — and the remote host's figure accordingly read 2218, 836, 429, 1588 and
 * 2180 ms across five runs of unchanged code. `scripts/lib/retainHostSmoke.mjs` now runs the whole
 * launcher N times (one cold sample per host PROCESS, which is the only way to take one) and
 * `scripts/lib/coldActivationSamples.mjs` aggregates them; that module's docblock is where the
 * choice of statistic is argued. This evaluator REFUSES a row that is not a distribution: fewer
 * than MINIMUM_COLD_SAMPLES samples, a missing sample list, or a recorded p95 that does not
 * match the samples beside it are each a failure, because every one of them is a way to put the
 * one-sample p95 back.
 *
 * ⛔ WARM KEEPS ITS RAW 150 ms CAP. The host is already bootstrapped by then — there is nothing to
 * subtract, and subtracting the baseline from it would hand warm activation a free allowance.
 */
import { MINIMUM_COLD_SAMPLES, aggregateColdActivation } from './coldActivationSamples.mjs';

export const MARGINAL_COLD_CAP_MILLISECONDS = 300;
export const WARM_CAP_MILLISECONDS = 150;

export const ACTIVATION_PHASE_CAPS = Object.freeze({
  cold: MARGINAL_COLD_CAP_MILLISECONDS,
  warm: WARM_CAP_MILLISECONDS,
});

const isFiniteNumber = (value) => typeof value === 'number' && Number.isFinite(value);

/**
 * Returns `{ failures, summary }`. Never throws and never exits: the launcher owns the exit code,
 * and a function that calls `process.exit` cannot be unit tested.
 */
export const evaluateActivationBudget = (record, { label = 'the host' } = {}) => {
  const failures = [];
  const activation = record?.activationMilliseconds;

  /**
   * ⛔ THE BASELINE IS REQUIRED, AND ITS ABSENCE IS A FAILURE RATHER THAN A ZERO.
   *
   * Defaulting a missing baseline to 0 would make `cold - baseline` equal raw cold — the gate would
   * then silently switch back to the metric this work replaced, and on the remote host it would
   * fail for a reason that is not ours. Defaulting it to "skip the check" is worse: a harness that
   * stopped loading the probe would turn the budget off entirely and still exit 0.
   */
  const baseline = record?.hostBaselineMilliseconds;
  let baselineMilliseconds;
  if (baseline === undefined || baseline === null || typeof baseline !== 'object') {
    failures.push(
      `${label} recorded no hostBaselineMilliseconds, so the host bootstrap cost is unknown and the `
      + 'marginal activation cost cannot be computed. An absent baseline is not a zero.',
    );
  } else if (baseline.measured !== true) {
    failures.push(
      `${label} did not measure the host bootstrap baseline`
      + `${typeof baseline.reason === 'string' ? `: ${baseline.reason}` : '.'}`,
    );
  } else if (baseline.isolated !== true) {
    /**
     * ⛔ A CONTAMINATED BASELINE IS WORSE THAN NO BASELINE. The control host must not be able to load
     * the extension under test: if it can, the extension's own module load lands inside the number
     * that is subtracted from the extension's own module load. Measured, that turns a 2.35 MB
     * regression into a FASTER cold activation — see `scripts/vscode-baseline-smoke.cjs`.
     */
    failures.push(
      `${label}'s host bootstrap baseline was not measured in isolation — the extension under test `
      + 'was loadable in the control host, so the baseline contains the cost it is meant to exclude.',
    );
  } else if (!isFiniteNumber(baseline.milliseconds) || baseline.milliseconds < 0) {
    failures.push(
      `${label} recorded a host bootstrap baseline of ${JSON.stringify(baseline.milliseconds)}, `
      + 'which is not a measurement.',
    );
  } else {
    baselineMilliseconds = baseline.milliseconds;
  }

  for (const phase of ['cold', 'warm']) {
    const measurement = activation?.[phase];
    // ⛔ NAMED, NOT DEREFERENCED. A record missing a phase used to TypeError, which reports a crash
    // rather than the fact that the budget was never measured.
    if (measurement === undefined || measurement === null || !isFiniteNumber(measurement.p95)) {
      failures.push(`${label} recorded no ${phase} activation measurement.`);
      continue;
    }
    // ⛔ THE CAP IN THE RECORD HAS TO BE THE CAP, so a smoke cannot widen the budget by writing a
    // bigger number into its own evidence.
    if (measurement.capMilliseconds !== ACTIVATION_PHASE_CAPS[phase]) {
      failures.push(
        `${label} recorded a ${phase} cap of ${JSON.stringify(measurement.capMilliseconds)} ms, `
        + `not AD-38 §2's ${ACTIVATION_PHASE_CAPS[phase]} ms.`,
      );
    }
    if (measurement.measured !== true) {
      failures.push(`${label}: ${phase} activation was never measured (the extension was already active).`);
    }
  }

  const cold = activation?.cold;
  const warm = activation?.warm;
  let marginalMilliseconds;
  let rawColdMilliseconds = null;
  if (cold !== undefined && cold !== null) {
    const samples = Array.isArray(cold.samples) ? cold.samples : null;
    rawColdMilliseconds = isFiniteNumber(cold.rawMilliseconds?.p95) ? cold.rawMilliseconds.p95 : null;
    if (samples === null) {
      /**
       * ⛔ NO SAMPLE LIST IS NOT A ONE-SAMPLE PASS. This is the shape the defect had: a `p95` key
       * with nothing behind it. Refusing it is what stops the old record silently surviving.
       */
      failures.push(
        `${label} recorded cold activation without a sample list, so its p95 is a single `
        + 'observation wearing a statistic\'s name. Cold activation must be sampled across at least '
        + `${MINIMUM_COLD_SAMPLES} fresh host processes.`,
      );
    } else if (samples.length < MINIMUM_COLD_SAMPLES) {
      failures.push(
        `${label} recorded ${samples.length} cold sample(s); AD-38 §2's cold budget is enforced on a `
        + `p95 and needs at least ${MINIMUM_COLD_SAMPLES}.`,
      );
    } else {
      /**
       * ⛔ THE RECORDED STATISTIC IS RECOMPUTED FROM THE SAMPLES BESIDE IT. A smoke cannot widen the
       * budget by writing a smaller number into its own evidence any more than it can by writing a
       * bigger cap, and the paired subtraction is re-done here rather than trusted.
       */
      const recomputed = aggregateColdActivation(
        samples.map(sample => ({
          cold: { measured: sample?.coldMilliseconds !== null, milliseconds: sample?.coldMilliseconds },
          baseline: {
            measured: sample?.baselineMilliseconds !== null,
            isolated: sample?.baselineIsolated !== false,
            milliseconds: sample?.baselineMilliseconds,
          },
        })),
      ).cold;
      if (recomputed.measured !== true) {
        failures.push(
          `${label}: ${recomputed.unmeasuredReasons.join('; ') || 'a cold sample was not measured'}. `
          + 'An unmeasured sample is not a fast one.',
        );
      }
      const recordedP95 = cold.marginalMilliseconds?.p95;
      if (!isFiniteNumber(recordedP95) || recomputed.marginalMilliseconds === null
        || Math.abs(recordedP95 - recomputed.marginalMilliseconds.p95) > 0.002) {
        failures.push(
          `${label} recorded a marginal cold p95 of ${JSON.stringify(recordedP95)} ms, but its own `
          + `${samples.length} samples give ${JSON.stringify(recomputed.marginalMilliseconds?.p95 ?? null)} ms.`,
        );
      }
      if (recomputed.marginalMilliseconds !== null && recomputed.measured === true) {
        marginalMilliseconds = recomputed.marginalMilliseconds.p95;
        if (marginalMilliseconds > MARGINAL_COLD_CAP_MILLISECONDS) {
          /**
           * ⚠️ THE MEDIAN AND THE WHOLE SAMPLE LIST TRAVEL WITH THE FAILURE. The p95 enforces, and at
           * these sample counts it is tail-weighted on purpose — so the reader is handed what they
           * need to tell "one aberrant run" from "the distribution moved" WITHOUT having to trust
           * the gate. No sample is dropped to make this message smaller.
           */
          failures.push(
            `${label}: marginal cold activation p95 ${marginalMilliseconds} ms exceeds `
            + `${MARGINAL_COLD_CAP_MILLISECONDS} ms over ${samples.length} fresh host processes `
            + `(min ${recomputed.marginalMilliseconds.min}, median ${recomputed.marginalMilliseconds.median}, `
            + `max ${recomputed.marginalMilliseconds.max}; raw cold p95 ${recomputed.rawMilliseconds.p95} ms, `
            + `paired baseline median ${recomputed.baselineMilliseconds.median} ms). Samples: `
            + `${samples.map(sample => `${sample.marginalMilliseconds}`).join(', ')}.`,
          );
        }
      }
    }
  }
  if (isFiniteNumber(warm?.p95) && warm?.measured === true && warm.p95 > WARM_CAP_MILLISECONDS) {
    // ⚠️ RAW, deliberately: warm activation does not pay the host bootstrap, so there is nothing to
    // subtract from it.
    failures.push(`${label}: warm p95 ${warm.p95} ms exceeds ${WARM_CAP_MILLISECONDS} ms.`);
  }

  return {
    failures,
    withinBudget: failures.length === 0,
    rawColdMilliseconds,
    coldSampleCount: Array.isArray(cold?.samples) ? cold.samples.length : 0,
    coldSamples: Array.isArray(cold?.samples) ? cold.samples : [],
    marginalColdDistribution: cold?.marginalMilliseconds ?? null,
    hostBaselineMilliseconds: baselineMilliseconds ?? null,
    marginalColdMilliseconds: marginalMilliseconds ?? null,
    warmMilliseconds: isFiniteNumber(warm?.p95) ? warm.p95 : null,
    summary: `${label} activation over ${Array.isArray(cold?.samples) ? cold.samples.length : 0} cold `
      + `samples: raw cold p95 ${rawColdMilliseconds === null ? 'unmeasured' : `${rawColdMilliseconds} ms`}`
      + `, paired baseline median ${baselineMilliseconds === undefined ? 'unmeasured' : `${baselineMilliseconds} ms`}`
      + `, MARGINAL p95 ${marginalMilliseconds === undefined ? 'uncomputable' : `${marginalMilliseconds} ms`}`
      + ` (median ${cold?.marginalMilliseconds?.median ?? 'n/a'}, min ${cold?.marginalMilliseconds?.min ?? 'n/a'}`
      + `, max ${cold?.marginalMilliseconds?.max ?? 'n/a'})`
      + ` (cap ${MARGINAL_COLD_CAP_MILLISECONDS}); warm p95 `
      + `${isFiniteNumber(warm?.p95) ? `${warm.p95} ms` : 'unmeasured'} (cap ${WARM_CAP_MILLISECONDS}).`,
  };
};

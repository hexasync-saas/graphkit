/**
 * THE CONTROL RUN — a whole extension host, started the same way, running ONLY the empty probe.
 *
 * ⛔ IT IS A SEPARATE HOST LAUNCH, AND THAT IS A MEASURED NECESSITY RATHER THAN TIDINESS.
 *
 * The obvious design is to activate the probe first inside the main smoke and subtract its cost
 * there. That was built, and then measured, and it is WRONG — it hides the exact regression the
 * metric exists to catch. The extension under test activates on `onStartupFinished`, so the host
 * starts loading its module as soon as the workbench is ready; `await probe.activate()` yields the
 * event loop, the host finishes that load during the await, and the load's cost lands in the
 * BASELINE instead of in cold activation. Measured on VS Code stable, same harness, same machine:
 *
 *   345 KB bundle (fa85ecd)          probe 137.6 ms, then cold 15.9 ms
 *   2.35 MB bundle (regression)      probe 717.9 ms, then cold  3.2 ms
 *
 * The 2.35 MB regression made cold activation go DOWN, by five times, because the extra ~580 ms of
 * module load was charged to the control. An in-run probe is not a control; it is a head start.
 *
 * So the control is what the original experiment was: the same harness, the same host build, with
 * the extension under test ABSENT entirely. The probe is then the only thing the host loads, its
 * cold activation is the host's bootstrap cost with nothing of ours in it, and the main run measures
 * cold activation exactly as it always did. `scripts/lib/activationBudget.mjs` enforces AD-38 §2's
 * 300 ms on the difference.
 *
 * ⛔ `isolated` IS ASSERTED, NOT ASSUMED. If the extension under test is loadable in the control
 * host, the baseline is contaminated by the very thing it is supposed to exclude, and the budget
 * evaluator treats that as a failure rather than measuring it anyway.
 */
const vscode = require('vscode');
const { measureHostBaseline } = require('./lib/hostBaseline.cjs');

const UNDER_TEST = 'beehexa-corp.workflow-designer-vscode';

async function run() {
  const baseline = await measureHostBaseline(vscode);
  const contaminant = vscode.extensions.getExtension(UNDER_TEST);
  console.log(JSON.stringify({
    marker: 'VSCODE_HOST_BASELINE_OK',
    hostBaselineMilliseconds: {
      ...baseline,
      isolated: contaminant === undefined || contaminant === null,
      vscodeVersion: vscode.version,
    },
  }));
}

module.exports = { run };

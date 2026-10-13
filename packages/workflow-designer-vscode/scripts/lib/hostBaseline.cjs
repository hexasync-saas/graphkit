/**
 * ⚠️ `globalThis.performance`, NOT `require('node:perf_hooks')`. This module is also bundled into the
 * BROWSER smoke (`verify-vscode-web.mjs` runs esbuild with `platform: 'browser'`), where a
 * `node:perf_hooks` specifier does not resolve and the bundle fails to build. The global exists in
 * every host in the `engines` range — Node 16 and up, and every browser.
 */
const now = () => globalThis.performance.now();

/**
 * The CONTROL for AD-38 §2's activation budget, activated FIRST in every host smoke.
 *
 * ⛔ WHY THERE IS A CONTROL AT ALL. `extension.activate()` charges the whole extension-host
 * bootstrap to whichever extension activates first in a session. Measured on a real VS Code
 * `serve-web` remote host, an extension of two lines and zero imports —
 * `test-harness/host-baseline-extension/main.js` — costs 1481-1635 ms cold. The 300 ms cap is
 * therefore unreachable on that host by ANY extension, and enforcing it on the raw number measures
 * the host rather than our code.
 *
 * So the probe is activated first, its cost is recorded as `hostBaselineMilliseconds`, and the cap
 * is enforced on `cold - hostBaseline` by the launcher. Raw cold stays in the record beside it so
 * both halves are auditable.
 *
 * ⛔ IT MUST BE ACTIVATED BEFORE THE EXTENSION UNDER TEST. Second place is worth nothing: by then
 * the bootstrap is already paid and the baseline would come back near zero, which would quietly turn
 * the marginal metric back into the raw one.
 *
 * ⛔ AN UNMEASURED BASELINE IS NOT ZERO. `measured: false` travels with the reason, and
 * `scripts/lib/activationBudget.mjs` treats it as a FAILURE rather than substituting a zero that
 * would make the subtraction a no-op and the gate a rubber stamp.
 */
const HOST_BASELINE_EXTENSION_ID = 'beehexa-corp.beehexa-workflow-designer-host-baseline';

const measureHostBaseline = async (vscode) => {
  const probe = vscode.extensions.getExtension(HOST_BASELINE_EXTENSION_ID);
  if (probe === undefined || probe === null) {
    return {
      measured: false,
      extensionId: HOST_BASELINE_EXTENSION_ID,
      milliseconds: null,
      reason: 'the host bootstrap probe extension was not loaded by the harness',
    };
  }
  if (probe.isActive === true) {
    return {
      measured: false,
      extensionId: HOST_BASELINE_EXTENSION_ID,
      milliseconds: null,
      reason: 'the host bootstrap probe was already active, so its cold cost was never observed',
    };
  }
  const started = now();
  await probe.activate();
  return {
    measured: true,
    extensionId: HOST_BASELINE_EXTENSION_ID,
    milliseconds: Number((now() - started).toFixed(3)),
    reason: null,
  };
};

module.exports = { HOST_BASELINE_EXTENSION_ID, measureHostBaseline };

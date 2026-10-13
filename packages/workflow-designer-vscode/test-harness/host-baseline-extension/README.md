# Host bootstrap baseline probe — TEST HARNESS, NEVER SHIPPED

This directory is not an extension anybody installs. It is the CONTROL in AD-38 §2's activation
measurement, and it exists because the metric the cap was written against turned out to measure
something the extension does not control.

## The measurement that forced it

`extension.activate()` is the first thing a host smoke calls, and on a REMOTE extension host the
first `activate()` of the session is charged the entire extension-host bootstrap — the server
connection, the host process start, the shared-process handshake. Measured on this machine against a
VS Code `serve-web` server:

| extension activated first                    | cold `activate()` |
| -------------------------------------------- | ----------------- |
| this probe (`exports.activate = () => {}`)    | 103–130 ms (remote, isolated extensions dir) |
| this probe, with 79 unrelated extensions installed beside it | 370–1714 ms |
| the Workflow Designer extension               | 124–201 ms (remote, isolated extensions dir) |
| this probe, VS Code desktop stable            | ~125 ms; desktop 1.90.0 floor 103–275 ms, median ~148 ms (the retired 1.74.3 floor measured ~244 ms) |

A two-line extension with zero imports is NOT free: the first `activate()` of a session pays the
whole host bootstrap, and that is why the budget is enforced on `cold − hostBaseline` — the MARGINAL
cost, which is the only part the extension's own code decides. The raw number and the baseline are
both recorded, so the figure is auditable rather than asserted.

⛔ **CORRECTED, 2026-10-01.** This table used to read "1481–1635 ms" for the probe and concluded that
300 ms was unreachable on the remote host by any extension. Both numbers were real, and both were
measured in a host that had the developer's 79 other extensions installed — while the control host
had none. `scripts/verify-vscode-remote.mjs` now gives both hosts a run-owned extensions directory
holding only the artefact under test (the desktop and web launchers always did), and the paired
measurement above is what the same probe costs with and without that company. The ~1.5 s was host
contention from unrelated extensions, charged to whatever the smoke happened to be timing.

## One probe run per cold sample, and why there are nine of them

The probe is activated once per launcher run, not once per release. A cold activation can be
observed only once per extension-host PROCESS — every later `activate()` resolves from cache, which
is what the twenty warm samples measure — so a cold *distribution* needs N fresh host processes.
`scripts/lib/retainHostSmoke.mjs` therefore runs the whole launcher child N times (nine by default,
`BWD_COLD_SAMPLES`, floor five), and each run performs BOTH launches it always did: this probe in an
isolated control host, then the extension under test in a fresh host.

⛔ **The baseline is re-measured in every run, and the subtraction is paired within the run.** Both
terms move with machine load — this probe has been measured at 98 ms and at 116 ms on the remote
host minutes apart — so `p95(cold) − p95(baseline)` would be a difference nobody observed. The
evidence row keeps every sample, its own baseline and its own marginal value;
`scripts/lib/coldActivationSamples.mjs` is where the choice of enforcing statistic is argued.

This matters because the single-sample metric was demonstrably noise: across five runs of unchanged
code the remote host's raw cold figure read 2218, 836, 429, 1588 and 2180 ms, and the release gate's
verdict followed whichever one was last.

## Why it must stay empty

The probe's one job is to be the cheapest activation the host can perform. It has:

- `exports.activate = () => {}` and nothing else — no imports at all, not even `vscode`;
- no `activationEvents`, so nothing but a smoke's explicit `activate()` ever starts it;
- a `main` and a `browser` entry, because the desktop/remote hosts and the web worker host load
  different fields and the baseline has to be measurable on all three.

⛔ ADDING AN IMPORT HERE SILENTLY RAISES THE BUDGET. Every millisecond the probe spends is a
millisecond subtracted from the extension's measured cost. `src/__tests__/activationBudget.atdd.spec.ts`
asserts the two entry files byte-for-byte for exactly that reason.

## Why it is not in the VSIX

`package.json:files` lists `dist`, `images/icon.png`, `assets/release-cohort.json` and `LICENSE`;
`scripts/build.mjs` copies `dist`, `images`, `assets` and `LICENSE` into `vsix-staging/`. This
directory is in neither list, so it cannot reach the artefact — and
`src/__tests__/activationBudget.atdd.spec.ts` asserts that over the staged tree rather than trusting
the lists.

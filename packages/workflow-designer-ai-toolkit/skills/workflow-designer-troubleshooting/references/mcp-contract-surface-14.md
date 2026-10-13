<!-- Canonical source: bwd://docs/mcp-contract-surface; section 14 -->
### I/O matrix

| Scenario | Shape | Aggregation | Unknown policy | Next action |
| --- | --- | --- | --- | --- |
| `out-of-session-healthy` | `all-checks-in-source-order` | `all-pass-is-healthy` | `none` | `none` |
| `out-of-session-prerequisite-failure` | `all-checks-in-source-order` | `any-fail-is-unhealthy` | `blocked-is-could-not-measure-never-pass` | `repair-earliest-failed-prerequisite-and-rerun` |
| `in-session` | `all-checks-in-source-order` | `fail-before-unknown-before-healthy` | `unavailable-observation-is-could-not-measure-never-pass` | `inspect-reason-repair-and-rerun` |
| `semantic-parity-gate` | `gate-rejects-drift` | `review-required` | `never-infer-pass` | `deliberate-source-review` |

For an out-of-session prerequisite failure, the produced report retains every outcome it actually measured and every later check ID. Repair the earliest failed prerequisite and rerun; do not infer a result for a probe that could not run. A timeout, interrupted request, malformed response, or transport failure after initialization can leave all five aggregate content outcomes unmeasured; restore and inspect the live probe before diagnosing resource, prompt, example, profile, or trace declarations. The semantic-parity gate—not Doctor dispatch—rejects a changed check, order, status meaning, diagnostic, or mode-specific measurement until deliberate source review; regenerating the chapter alone does not approve drift.


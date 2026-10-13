<!-- Canonical source: bwd://docs/troubleshooting; section 89 -->
### `DESIGNER_JSONATA_TIMEOUT`

**Symptom:** An expression took longer than its allotted time and was stopped before finishing.

**Cause:** The complete isolated JSONata evaluation batch did not finish before its graph-selected fixed deadline: T1 is 250 ms, T2 is 1,000 ms, and T3 is 5,000 ms. The evaluator terminates and reaps the worker and marks every rule in that batch with the timeout fallback.

**What to change:** Simplify or remove expensive expressions (especially unbounded regex, sequence, mapping, sorting, or repeated work) and reduce the number of step-by-JSONata-rule evaluations so the whole batch completes within its selected tier. The tier is selected from workflow node, route, and depth metrics; retrying unchanged work is not a supported correction.

**Related Guidelines topic:** [`node-rules`](bwd://topic/node-rules)

<a id="troubleshooting-designer-jsonata-memory-limit-exceeded"></a>

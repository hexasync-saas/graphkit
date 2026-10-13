<!-- Canonical source: bwd://docs/troubleshooting; section 90 -->
### `DESIGNER_JSONATA_MEMORY_LIMIT_EXCEEDED`

**Symptom:** An expression used more memory than allowed and was stopped before finishing.

**Cause:** The isolated evaluator hit its memory boundary: the worker reported an out-of-memory condition, exited with a recognized worker-memory error, or an evaluation raised a recognized heap/allocation/oversized-sequence or range error. The worker is terminated and all rules in the batch use the unknown fallback.

**What to change:** Rewrite expressions to bound ranges, arrays, sequences, maps, sorts, regex expansion, and intermediate values, and reduce the number or size of JSONata evaluations. The worker limits are fixed at 48 MiB old generation plus 16 MiB young generation (reported as 64 MiB total); retrying identical work is not a valid correction.

**Related Guidelines topic:** [`node-rules`](bwd://topic/node-rules)

<a id="troubleshooting-designer-jsonata-runtime-unavailable"></a>

<!-- Canonical source: bwd://docs/troubleshooting; section 94 -->
### `DESIGNER_JSONATA_TOTAL_SOURCE_LIMIT_EXCEEDED`

**Symptom:** All the expressions together are longer than the fixed limit on their combined length.

**Cause:** The UTF-8 byte lengths of all JSONata classifier expressions in nodeRules exceed DESIGNER_PROFILE_LIMITS.maxTotalExpressionBytes (256 KiB). Validation adds every JSONata declaration's source, including disabled rules.

**What to change:** Reduce the combined JSONata expression source to at most 256 KiB by removing or shortening expressions or converting exact comparisons to simple matcher/result rules. Disabling declarations does not reduce the aggregate validation total, and retrying unchanged source cannot pass.

**Related Guidelines topic:** [`node-rules`](bwd://topic/node-rules)


<a id="troubleshooting-topic-connectivity"></a>

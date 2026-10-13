<!-- Canonical source: bwd://docs/troubleshooting; section 82 -->
### `DESIGNER_NODE_CLASSIFICATION_LIMIT_EXCEEDED`

**Symptom:** Deciding how to draw the steps hit a fixed work limit, so some results fell back to defaults.

**Cause:** The complete compilation exceeded one of the aggregate node-classification budgets reported in safeDetails.limit: operations (65,536), allocations (65,536), or diagnostic-details references (16,384). Snapshot capture, rule preparation/evaluation, matching, traces, and multi-match/invalid-rule details all consume these shared budgets.

**What to change:** Use safeDetails.limit to target the reduction: reduce workflow steps and enabled node rules for operations, simplify or shrink nested rule-input snapshot data and the step-by-rule result set for allocations, and eliminate overlapping or invalid applicable rules for diagnostic-details. The maximum is fixed in safeDetails.maximum, so an unchanged retry is not a correction.

**Related Guidelines topic:** [`node-rules`](bwd://topic/node-rules)

<a id="troubleshooting-designer-node-trace-target-not-found"></a>

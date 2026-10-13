<!-- Canonical source: bwd://docs/troubleshooting; section 83 -->
### `DESIGNER_NODE_TRACE_TARGET_NOT_FOUND`

**Symptom:** The step you asked to trace node rules for is not present in the drawn workflow.

**Cause:** bwd_trace_node_rule could not find a compiled scene node whose workflowPath exactly equals the requested path and whose id exactly equals the requested stepIdentity.

**What to change:** Change the trace query to the exact workflowPath and node id present in the current compiled scene, preserving case and every path segment. If the workflow changed, obtain coordinates from the newly compiled scene before querying again; retrying an unchanged missing coordinate has no effect.

**Related Guidelines topic:** [`node-rules`](bwd://topic/node-rules)

<a id="troubleshooting-designer-rule-input-reflection-failed"></a>

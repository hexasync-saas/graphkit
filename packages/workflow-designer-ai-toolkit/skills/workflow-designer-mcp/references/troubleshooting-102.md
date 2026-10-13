<!-- Canonical source: bwd://docs/troubleshooting; section 102 -->
### `DESIGNER_CONNECTIVITY_TRACE_TARGET_NOT_FOUND`

**Symptom:** The connection you asked to trace rules for is not present in the drawn workflow.

**Cause:** The connection you asked to trace rules for is not present in the drawn workflow.

**What to change:** Use the exact workflowPath, source step identity, and target step identity of a route present in the compiled renderer scene; if the route should exist, first correct the workflow route that omitted it.

**Related Guidelines topic:** [`connectivity`](bwd://topic/connectivity)

<a id="troubleshooting-routing-reader-unknown"></a>

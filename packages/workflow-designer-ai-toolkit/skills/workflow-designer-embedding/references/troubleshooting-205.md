<!-- Canonical source: bwd://docs/troubleshooting; section 205 -->
### `EDGE_READABILITY_ENDPOINT_SCOPE_MISMATCH`

**Symptom:** A connection starts in a different workflow from the one it claims to belong to.

**Cause:** A connection starts in a different workflow from the one it claims to belong to.

**What to change:** Set both source.workflowPath and target.workflowPath equal to the route workflowPath.

**Related Guidelines topic:** [`connectivity`](bwd://topic/connectivity)

<a id="troubleshooting-edge-readability-executable-input"></a>

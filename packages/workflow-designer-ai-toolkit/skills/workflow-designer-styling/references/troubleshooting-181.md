<!-- Canonical source: bwd://docs/troubleshooting; section 181 -->
### `MISMATCHED_ROUTING_WORKFLOW_PATH`

**Symptom:** A connection joins steps that do not both live in the workflow that declares it.

**Cause:** A connection joins steps that do not both live in the workflow that declares it.

**What to change:** For flat input, keep route and both endpoints in its declared workflow; for scoped model-owned input, remove redundant workflowPath fields and keep owned nodes in their producing workflow.

**Related Guidelines topic:** [`connectivity`](bwd://topic/connectivity)

<a id="troubleshooting-missing-routing-scene-root"></a>

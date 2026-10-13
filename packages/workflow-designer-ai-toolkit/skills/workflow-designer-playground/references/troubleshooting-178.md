<!-- Canonical source: bwd://docs/troubleshooting; section 178 -->
### `INVALID_ROUTING_WORKFLOW_PARENT`

**Symptom:** The top-level workflow in the drawing was given a parent, but nothing may sit above it.

**Cause:** The top-level workflow in the drawing was given a parent, but nothing may sit above it.

**What to change:** Omit parentWorkflowPath on the root; on a child set it to the immediate prefix of workflowPath.

**Related Guidelines topic:** [`connectivity`](bwd://topic/connectivity)

<a id="troubleshooting-invalid-routing-workflow-path"></a>

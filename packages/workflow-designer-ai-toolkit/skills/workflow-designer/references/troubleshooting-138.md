<!-- Canonical source: bwd://docs/troubleshooting; section 138 -->
### `INVALID_LAYOUT_WORKFLOW_PARENT`

**Symptom:** The top-level workflow was given a parent, but nothing may sit above it.

**Cause:** The top-level workflow was given a parent, but nothing may sit above it.

**What to change:** Omit parentWorkflowPath on the root; on a child, set it exactly to workflowPath without its last segment.

**Related Guidelines topic:** [`connectivity`](bwd://topic/connectivity)

<a id="troubleshooting-invalid-layout-workflow-path"></a>

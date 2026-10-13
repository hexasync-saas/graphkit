<!-- Canonical source: bwd://docs/troubleshooting; section 115 -->
### `DISCONNECTED_LAYOUT_WORKFLOW`

**Symptom:** A workflow is not reachable from the top-level workflow, so it has no place in the drawing.

**Cause:** A workflow is not reachable from the top-level workflow, so it has no place in the drawing.

**What to change:** Change workflowPath so it begins with the scene root path and declare the complete parent chain beneath that root.

**Related Guidelines topic:** [`connectivity`](bwd://topic/connectivity)

<a id="troubleshooting-duplicate-layout-group-id"></a>

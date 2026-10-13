<!-- Canonical source: bwd://docs/troubleshooting; section 157 -->
### `DISCONNECTED_ROUTING_WORKFLOW`

**Symptom:** A workflow is not reachable from the top-level workflow, so its connections cannot be drawn.

**Cause:** A workflow is not reachable from the top-level workflow, so its connections cannot be drawn.

**What to change:** Make every workflowPath descend from scene.workflowPath and include its parent declarations.

**Related Guidelines topic:** [`connectivity`](bwd://topic/connectivity)

<a id="troubleshooting-duplicate-routing-node-id"></a>

<!-- Canonical source: bwd://docs/troubleshooting; section 112 -->
### `CROSS_WORKFLOW_LAYOUT_ROUTE`

**Symptom:** A connection crosses out of the workflow that declares it; connections must stay inside their own workflow.

**Cause:** A connection crosses out of the workflow that declares it; connections must stay inside their own workflow.

**What to change:** Keep the route, source endpoint, and target endpoint on the route’s declared workflowPath; represent cross-workflow flow outside this layout-route contract.

**Related Guidelines topic:** [`connectivity`](bwd://topic/connectivity)

<a id="troubleshooting-cyclic-layout-component"></a>

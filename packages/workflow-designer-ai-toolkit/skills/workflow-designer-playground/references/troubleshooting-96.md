<!-- Canonical source: bwd://docs/troubleshooting; section 96 -->
### `DESIGNER_WORKFLOW_ROUTING_REFLECTION_FAILED`

**Symptom:** The connection information in the workflow could not be examined, so no connections were derived from it.

**Cause:** The connection information in the workflow could not be examined, so no connections were derived from it.

**What to change:** Replace the value at the reported source path with an ordinary inspectable data value; remove proxies or objects whose prototype/property-descriptor inspection throws. Recompile rather than retrying the unchanged object.

**Related Guidelines topic:** [`connectivity`](bwd://topic/connectivity)

<a id="troubleshooting-designer-workflow-routing-inherited-value"></a>

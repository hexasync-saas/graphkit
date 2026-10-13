<!-- Canonical source: bwd://docs/troubleshooting; section 180 -->
### `MISMATCHED_ROUTING_GEOMETRY`

**Symptom:** The top-level workflow reports two different sets of coordinates for itself, and they must agree.

**Cause:** The top-level workflow reports two different sets of coordinates for itself, and they must agree.

**What to change:** Make root localBounds equal bounds; for children/nodes, make absolute bounds equal parent/workflow origin plus localBounds with matching dimensions.

**Related Guidelines topic:** [`connectivity`](bwd://topic/connectivity)

<a id="troubleshooting-mismatched-routing-workflow-path"></a>

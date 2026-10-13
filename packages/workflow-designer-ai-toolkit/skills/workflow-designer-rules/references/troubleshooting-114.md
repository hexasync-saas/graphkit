<!-- Canonical source: bwd://docs/troubleshooting; section 114 -->
### `CYCLIC_LAYOUT_VALUE`

**Symptom:** Placement input refers back to itself in a loop, which cannot be processed.

**Cause:** Placement input refers back to itself in a loop, which cannot be processed.

**What to change:** Copy the layout data into an acyclic tree and remove self/back references.

**Related Guidelines topic:** [`connectivity`](bwd://topic/connectivity)

<a id="troubleshooting-disconnected-layout-workflow"></a>

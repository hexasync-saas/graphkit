<!-- Canonical source: bwd://docs/troubleshooting; section 156 -->
### `CYCLIC_ROUTING_VALUE`

**Symptom:** Connection-drawing input refers back to itself in a loop, which cannot be processed.

**Cause:** Connection-drawing input refers back to itself in a loop, which cannot be processed.

**What to change:** Copy edge-routing input into an acyclic data tree and remove self/back references.

**Related Guidelines topic:** [`connectivity`](bwd://topic/connectivity)

<a id="troubleshooting-disconnected-routing-workflow"></a>

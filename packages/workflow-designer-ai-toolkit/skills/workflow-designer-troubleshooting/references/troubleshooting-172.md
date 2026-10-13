<!-- Canonical source: bwd://docs/troubleshooting; section 172 -->
### `INVALID_ROUTING_GEOMETRY`

**Symptom:** A box given for connection drawing has missing, impossible, or non-numeric position or size.

**Cause:** A box given for connection drawing has missing, impossible, or non-numeric position or size.

**What to change:** Use finite safe x/y coordinates and strictly positive finite safe width/height, with sums and derived lane geometry still safely representable.

**Related Guidelines topic:** [`connectivity`](bwd://topic/connectivity)

<a id="troubleshooting-invalid-routing-node"></a>

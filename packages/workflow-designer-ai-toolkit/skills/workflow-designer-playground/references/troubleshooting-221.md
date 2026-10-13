<!-- Canonical source: bwd://docs/troubleshooting; section 221 -->
### `EDGE_READABILITY_SOURCE_PORT_MISMATCH`

**Symptom:** A line does not actually begin at the attachment point it claims to start from.

**Cause:** A line does not actually begin at the attachment point it claims to start from.

**What to change:** Make sourcePort.point equal points[0] and sourcePort.localPoint equal localPoints[0].

**Related Guidelines topic:** [`connectivity`](bwd://topic/connectivity)

<a id="troubleshooting-edge-readability-target-port-mismatch"></a>

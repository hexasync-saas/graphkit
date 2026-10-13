<!-- Canonical source: bwd://docs/troubleshooting; section 222 -->
### `EDGE_READABILITY_TARGET_PORT_MISMATCH`

**Symptom:** A line does not actually end at the attachment point it claims to finish at.

**Cause:** A line does not actually end at the attachment point it claims to finish at.

**What to change:** Make targetPort.point equal the final points entry and targetPort.localPoint equal the final localPoints entry.

**Related Guidelines topic:** [`connectivity`](bwd://topic/connectivity)

<a id="troubleshooting-edge-readability-text-limit-exceeded"></a>

<!-- Canonical source: bwd://docs/troubleshooting; section 196 -->
### `EDGE_READABILITY_AGGREGATE_POINT_LIMIT_EXCEEDED`

**Symptom:** The connection lines together contain more turning points than the readability check can examine.

**Cause:** The connection lines together contain more turning points than the readability check can examine.

**What to change:** Reduce the combined number of route points below the fixed aggregate point limit; retrying unchanged paths is invalid.

**Related Guidelines topic:** [`connectivity`](bwd://topic/connectivity)

<a id="troubleshooting-edge-readability-aggregate-text-limit-exceeded"></a>

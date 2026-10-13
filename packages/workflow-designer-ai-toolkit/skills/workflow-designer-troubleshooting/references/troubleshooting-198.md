<!-- Canonical source: bwd://docs/troubleshooting; section 198 -->
### `EDGE_READABILITY_BUDGET_EXCEEDED`

**Symptom:** The readability check ran out of its work allowance and stopped before examining everything.

**Cause:** The readability check ran out of its work allowance and stopped before examining everything.

**What to change:** Increase options.maxOperations or reduce route/segment/label complexity; unchanged input returns the same empty bounded fallback result.

**Related Guidelines topic:** [`connectivity`](bwd://topic/connectivity)

<a id="troubleshooting-edge-readability-collection-limit-exceeded"></a>

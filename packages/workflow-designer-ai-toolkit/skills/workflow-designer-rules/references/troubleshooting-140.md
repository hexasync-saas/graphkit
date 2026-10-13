<!-- Canonical source: bwd://docs/troubleshooting; section 140 -->
### `LAYOUT_COLLECTION_LIMIT_EXCEEDED`

**Symptom:** One of the lists given for placement is longer than the supported maximum.

**Cause:** One of the lists given for placement is longer than the supported maximum.

**What to change:** Reduce the reported layout array to at most the fixed collection limit; splitting an invalid oversized request into supported scenes is required before retrying.

**Related Guidelines topic:** [`connectivity`](bwd://topic/connectivity)

<a id="troubleshooting-layout-containment-depth-exceeded"></a>

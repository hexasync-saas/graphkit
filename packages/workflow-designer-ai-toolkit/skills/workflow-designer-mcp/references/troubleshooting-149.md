<!-- Canonical source: bwd://docs/troubleshooting; section 149 -->
### `SELF_ROUTED_LAYOUT_NODE`

**Symptom:** A step connects to itself, so it was placed using a stable fallback order.

**Cause:** A step connects to itself, so it was placed using a stable fallback order.

**What to change:** Remove the node-to-itself route or redirect it to a different node if fallback ordering is unwanted; otherwise the stable fallback is the supported result.

**Related Guidelines topic:** [`connectivity`](bwd://topic/connectivity)

<a id="troubleshooting-stale-layout-presentation-node"></a>

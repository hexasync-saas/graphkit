<!-- Canonical source: bwd://docs/troubleshooting; section 113 -->
### `CYCLIC_LAYOUT_COMPONENT`

**Symptom:** A cluster of steps links back on itself, so placement used a stable fallback arrangement for it.

**Cause:** A cluster of steps links back on itself, so placement used a stable fallback arrangement for it.

**What to change:** Remove or redirect at least one route in the reported node cycle if acyclic layering is required; otherwise accept the documented stable component-order fallback.

**Related Guidelines topic:** [`connectivity`](bwd://topic/connectivity)

<a id="troubleshooting-cyclic-layout-value"></a>

<!-- Canonical source: bwd://docs/troubleshooting; section 109 -->
### `ACCESSOR_LAYOUT_VALUE`

**Symptom:** A placement value computes itself on read; placement input must be plain stored data.

**Cause:** A placement value computes itself on read; placement input must be plain stored data.

**What to change:** Replace the getter/setter at the reported layout path with an own stored data property.

**Related Guidelines topic:** [`connectivity`](bwd://topic/connectivity)

<a id="troubleshooting-ambiguous-layout-presentation-target"></a>

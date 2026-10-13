<!-- Canonical source: bwd://docs/troubleshooting; section 195 -->
### `EDGE_READABILITY_ACCESSOR_INPUT`

**Symptom:** A readability-check value computes itself on read; this input must be plain stored data.

**Cause:** A readability-check value computes itself on read; this input must be plain stored data.

**What to change:** Replace the getter/setter or sparse accessor array slot at the reported path with an own stored data property.

**Related Guidelines topic:** [`connectivity`](bwd://topic/connectivity)

<a id="troubleshooting-edge-readability-aggregate-point-limit-exceeded"></a>

<!-- Canonical source: bwd://docs/troubleshooting; section 155 -->
### `ACCESSOR_ROUTING_VALUE`

**Symptom:** A connection-drawing value computes itself on read; this input must be plain stored data.

**Cause:** A connection-drawing value computes itself on read; this input must be plain stored data.

**What to change:** Replace the getter/setter or sparse accessor slot at the reported edge-routing path with an own stored data property.

**Related Guidelines topic:** [`connectivity`](bwd://topic/connectivity)

<a id="troubleshooting-cyclic-routing-value"></a>

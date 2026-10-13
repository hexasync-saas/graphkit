<!-- Canonical source: bwd://docs/troubleshooting; section 123 -->
### `INVALID_LAYOUT_GEOMETRY`

**Symptom:** A step's width or height is missing, zero, or not a sensible number.

**Cause:** A step's width or height is missing, zero, or not a sensible number.

**What to change:** At the reported path, use finite safely representable coordinates and strictly positive finite safe width/height values; also keep derived extents within Number.MAX_SAFE_INTEGER.

**Related Guidelines topic:** [`connectivity`](bwd://topic/connectivity)

<a id="troubleshooting-invalid-layout-group"></a>

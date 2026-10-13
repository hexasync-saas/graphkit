<!-- Canonical source: bwd://docs/troubleshooting; section 166 -->
### `EDGE_ROUTING_SEARCH_LIMIT_EXCEEDED`

**Symptom:** The search for a tidy path hit its fixed ceiling, so a simple predictable path was used.

**Cause:** The search for a tidy path hit its fixed ceiling, so a simple predictable path was used.

**What to change:** Simplify/reposition obstacles or reduce scene complexity so preferred-path search stays under its fixed ceilings; otherwise accept deterministic bounded fallback routing.

**Related Guidelines topic:** [`connectivity`](bwd://topic/connectivity)

<a id="troubleshooting-executable-routing-value"></a>

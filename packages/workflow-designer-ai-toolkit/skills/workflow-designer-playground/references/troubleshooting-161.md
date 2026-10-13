<!-- Canonical source: bwd://docs/troubleshooting; section 161 -->
### `EDGE_ROUTING_BUDGET_EXHAUSTED`

**Symptom:** Drawing the connection lines ran out of its work allowance, so simple predictable lines were used.

**Cause:** Drawing the connection lines ran out of its work allowance, so simple predictable lines were used.

**What to change:** Increase options.maxOperations to a sufficient non-negative safe integer or reduce routing scene complexity; unchanged input keeps the deterministic bounded fallback.

**Related Guidelines topic:** [`connectivity`](bwd://topic/connectivity)

<a id="troubleshooting-edge-routing-fallback-limit-exceeded"></a>

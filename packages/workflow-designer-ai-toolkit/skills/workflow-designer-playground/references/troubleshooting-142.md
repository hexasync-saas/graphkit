<!-- Canonical source: bwd://docs/troubleshooting; section 142 -->
### `LAYOUT_OPERATION_BUDGET_EXHAUSTED`

**Symptom:** Placement ran out of its work allowance, so a simple predictable arrangement was used instead.

**Cause:** Placement ran out of its work allowance, so a simple predictable arrangement was used instead.

**What to change:** Increase options.maxOperations to a sufficient non-negative safe integer or reduce the scene’s workflows/groups/nodes/routes; unchanged input will continue to use deterministic fallback placement.

**Related Guidelines topic:** [`connectivity`](bwd://topic/connectivity)

<a id="troubleshooting-layout-property-limit-exceeded"></a>

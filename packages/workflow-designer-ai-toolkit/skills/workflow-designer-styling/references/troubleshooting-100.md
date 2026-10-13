<!-- Canonical source: bwd://docs/troubleshooting; section 100 -->
### `DESIGNER_CONNECTIVITY_RULE_MULTI_MATCH`

**Symptom:** Several connection rules matched the same link; a fixed precedence order picked one winner.

**Cause:** Several connection rules matched the same link; a fixed precedence order picked one winner.

**What to change:** Change the matching enabled rules so only one wins for that endpoint pair: give the intended rule a distinct higher priority and/or make selectors differ in sourceShapeId/targetShapeId endpoint specificity. The declaration-index/id tie-break is deterministic but does not clear the warning.

**Related Guidelines topic:** [`connectivity`](bwd://topic/connectivity)

<a id="troubleshooting-designer-connectivity-limit-exceeded"></a>

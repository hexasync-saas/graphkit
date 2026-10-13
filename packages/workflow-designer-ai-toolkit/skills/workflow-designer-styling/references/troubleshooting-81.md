<!-- Canonical source: bwd://docs/troubleshooting; section 81 -->
### `DESIGNER_NODE_RULE_MULTI_MATCH`

**Symptom:** Several node rules matched the same step; a fixed precedence order picked one winner.

**Cause:** At least two enabled, valid node rules matched the same step. The compiler still chooses the first rule after sorting by priority descending, specificity descending, declaration index ascending, then rule id ascending, and reports every matched rule plus the winner.

**What to change:** If the overlap is unintended, make the matchers mutually exclusive or disable/remove the extra rule so only one rule matches that step. Merely lowering a rule's priority changes the winner but does not remove this diagnostic because both rules still match. If the overlap is intentional, no correction is required; use safeDetails.winner and safeDetails.matches to verify the deterministic result.

**Related Guidelines topic:** [`node-rules`](bwd://topic/node-rules)

<a id="troubleshooting-designer-node-classification-limit-exceeded"></a>

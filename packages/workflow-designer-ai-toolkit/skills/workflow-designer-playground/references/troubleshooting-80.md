<!-- Canonical source: bwd://docs/troubleshooting; section 80 -->
### `DESIGNER_NODE_RULE_MATCHER_INVALID`

**Symptom:** A node rule's match condition is not usable as written, so that rule was not applied.

**Cause:** A published simple-matcher field was given an array or record instead of an exact JSON scalar. Only null, boolean, string, or finite number values are normalized as exact predicates; an otherwise applicable rule with a retained non-scalar predicate falls back to unknown.

**What to change:** Replace the array or record at the reported matcher path with the exact null, boolean, string, or finite number value the workflow field must equal. If structural inspection is required, use the JSONata classifier branch rather than a simple matcher.

**Related Guidelines topic:** [`node-rules`](bwd://topic/node-rules)

<a id="troubleshooting-designer-node-rule-multi-match"></a>

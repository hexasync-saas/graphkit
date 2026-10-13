<!-- Canonical source: bwd://docs/troubleshooting; section 92 -->
### `DESIGNER_JSONATA_RULE_LIMIT_EXCEEDED`

**Symptom:** More expression-based rules were declared than the fixed limit on rule count allows.

**Cause:** The profile declares more than DESIGNER_PROFILE_LIMITS.maxJsonataRules (256) node rules using the classifier branch. Validation counts JSONata declarations regardless of their enabled value.

**What to change:** Reduce the number of classifier-based node-rule declarations to at most 256 by removing or merging rules or converting exact field comparisons to simple matcher/result rules. Setting excess JSONata rules to enabled: false does not lower this validation count.

**Related Guidelines topic:** [`node-rules`](bwd://topic/node-rules)

<a id="troubleshooting-designer-jsonata-expression-limit-exceeded"></a>

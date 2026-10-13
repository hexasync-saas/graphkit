<!-- Canonical source: bwd://docs/troubleshooting; section 79 -->
### `DESIGNER_NODE_RULE_FIELD_UNSUPPORTED`

**Symptom:** A node rule declares a field this version does not understand; remove it or correct the spelling.

**Cause:** An applicable simple node rule contains a matcher key outside the seven published fields id, key, type, displayType, provider, next, and rootStep. Unsupported matcher members are retained, but do not become valid predicates; when the rule's valid predicates match, the invalid applicable rule resolves the node to unknown.

**What to change:** Remove the unsupported matcher member or rename it to the intended published matcher field. If classification genuinely needs data outside those seven fields, replace the simple matcher/result branch with the implemented JSONata classifier branch and return a valid classification object.

**Related Guidelines topic:** [`node-rules`](bwd://topic/node-rules)

<a id="troubleshooting-designer-node-rule-matcher-invalid"></a>

<!-- Canonical source: bwd://docs/troubleshooting; section 85 -->
### `DESIGNER_JSONATA_SYNTAX_INVALID`

**Symptom:** An expression in a rule is not written correctly, so that rule could not run.

**Cause:** The isolated evaluator's pinned JSONata parser threw while compiling the rule's expression, so that rule could not be evaluated and the applicable failure used the unknown fallback.

**What to change:** Correct the JSONata syntax at the reported nodeRules classifier expression path so the pinned parser accepts it. Validate delimiters, operators, literals, paths, and function-call syntax; an unchanged retry cannot turn a parser error into a valid expression.

**Related Guidelines topic:** [`node-rules`](bwd://topic/node-rules)

<a id="troubleshooting-designer-jsonata-function-unsupported"></a>

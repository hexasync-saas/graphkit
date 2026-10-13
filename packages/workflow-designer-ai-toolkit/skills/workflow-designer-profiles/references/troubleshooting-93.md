<!-- Canonical source: bwd://docs/troubleshooting; section 93 -->
### `DESIGNER_JSONATA_EXPRESSION_LIMIT_EXCEEDED`

**Symptom:** A single expression is longer than the fixed limit on expression length.

**Cause:** One JSONata classifier expression is larger than DESIGNER_PROFILE_LIMITS.maxExpressionBytes (16 KiB) when measured as valid-Unicode UTF-8 source bytes.

**What to change:** Shorten the expression at the reported classifier.expression path to at most 16 KiB of UTF-8 source, for example by removing repeated clauses or replacing the rule with a simpler matcher where exact predicates suffice. The limit is bytes, not JavaScript character count, and disabling the rule does not bypass validation.

**Related Guidelines topic:** [`node-rules`](bwd://topic/node-rules)

<a id="troubleshooting-designer-jsonata-total-source-limit-exceeded"></a>

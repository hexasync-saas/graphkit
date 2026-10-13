<!-- Canonical source: bwd://docs/troubleshooting; section 303 -->
### A dynamic node rule exceeds its tier deadline.

**Symptom:** A dynamic node rule exceeds its tier deadline.

**Cause:** The isolated evaluator reached its fixed time bound and stopped the expression before accepting a result.

**What to change:** Simplify or remove the timed-out expression and keep its input bounded; retain the fallback classification and the timeout diagnostic meanwhile.

**Related Guidelines topic:** [`node-rules`](bwd://topic/node-rules)


<!-- Canonical source: bwd://docs/troubleshooting; section 98 -->
### `DESIGNER_WORKFLOW_ROUTING_ACCESSOR_VALUE`

**Symptom:** A connection value computes itself on read; connections must be plain stored values.

**Cause:** A connection value computes itself on read; connections must be plain stored values.

**What to change:** Replace the getter/setter at the reported routing path with a stored own data property containing the route value.

**Related Guidelines topic:** [`connectivity`](bwd://topic/connectivity)

<a id="troubleshooting-designer-workflow-routing-repeated-object"></a>

<!-- Canonical source: bwd://docs/troubleshooting; section 77 -->
### `DESIGNER_WORKFLOW_ITEM_LIMIT_EXCEEDED`

**Symptom:** The workflow you supplied holds more individual items than the fixed limit permits.

**Cause:** Workflow admission counted more than DESIGNER_PROFILE_LIMITS.maxItems (50,000) decoded items across the workflow root, steps, sub-workflows, and the keys and values inspected in recognized routing payloads.

**What to change:** Reduce the number of steps and sub-workflows and/or remove excess entries from route maps, conditions, cases, and other recognized routing payloads until the aggregate admitted item count is at most 50,000. Use the diagnostic sourcePath to identify the collection or routing value that crossed the budget; retrying unchanged input cannot pass it.

**Related Guidelines topic:** [`node-rules`](bwd://topic/node-rules)

<a id="troubleshooting-designer-workflow-string-limit-exceeded"></a>

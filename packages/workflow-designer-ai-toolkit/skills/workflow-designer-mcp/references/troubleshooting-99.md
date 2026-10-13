<!-- Canonical source: bwd://docs/troubleshooting; section 99 -->
### `DESIGNER_WORKFLOW_ROUTING_REPEATED_OBJECT`

**Symptom:** The same piece of connection data is reused in two places; give each step its own copy.

**Cause:** The same piece of connection data is reused in two places; give each step its own copy.

**What to change:** Create a separate routing record/array for each same-role location instead of reusing one object identity in multiple places; preserve equivalent scalar values if desired.

**Related Guidelines topic:** [`connectivity`](bwd://topic/connectivity)

<a id="troubleshooting-designer-connectivity-rule-multi-match"></a>

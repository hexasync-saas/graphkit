<!-- Canonical source: bwd://docs/troubleshooting; section 78 -->
### `DESIGNER_WORKFLOW_STRING_LIMIT_EXCEEDED`

**Symptom:** The workflow you supplied contains text longer than the fixed length limit.

**Cause:** A string admitted from workflow header or step fields, or a string/key reached while traversing a recognized routing payload, is longer than DESIGNER_PROFILE_LIMITS.maxStringLength (16,384 JavaScript string code units).

**What to change:** Shorten the string or routing key at the reported sourcePath to no more than 16,384 code units. This applies to admitted workflow identity/header fields, step identity/name/type/displayType/provider/next text, and traversed routing text; retrying the same value is not a correction.

**Related Guidelines topic:** [`node-rules`](bwd://topic/node-rules)

<a id="troubleshooting-designer-node-rule-field-unsupported"></a>

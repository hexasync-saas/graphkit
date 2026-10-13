<!-- Canonical source: bwd://docs/troubleshooting; section 88 -->
### `DESIGNER_JSONATA_OUTPUT_LIMIT_EXCEEDED`

**Symptom:** An expression returned more data than the fixed result limit allows, so its result was discarded.

**Cause:** Either one expression result serialized above the evaluator's 256 KiB output ceiling or the aggregate worker response for all step/rule evaluations could not fit within that same ceiling; outcomes replaced or omitted during bounding receive this code and use the unknown fallback.

**What to change:** Return only null or the small five-field classification object instead of large arrays/records, and reduce the number of JSONata rule evaluations if their aggregate response still exceeds 256 KiB (for example by removing or converting suitable JSONata rules to simple matchers). The ceiling is fixed, so retrying the same batch and outputs is not a correction.

**Related Guidelines topic:** [`node-rules`](bwd://topic/node-rules)

<a id="troubleshooting-designer-jsonata-timeout"></a>

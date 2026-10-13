<!-- Canonical source: bwd://docs/troubleshooting; section 84 -->
### `DESIGNER_RULE_INPUT_REFLECTION_FAILED`

**Symptom:** The data a rule was to inspect could not be read, so the step was left unclassified.

**Cause:** While constructing the immutable RuleInputSnapshot, reflection of a workflow or step field failed because an operation such as prototype, descriptor, array, or enumerable-key inspection threw (for example, from a revoked or throwing Proxy). Classification cannot safely inspect a partial snapshot and uses the unknown fallback.

**What to change:** Replace the failing workflow/step value identified by sourcePath and safeDetails.field with inert plain records/arrays and ordinary own enumerable data properties whose reflection traps cannot throw. Recreate revoked proxies or remove the proxy/exotic wrapper before compiling; retrying the same throwing object is not valid.

**Related Guidelines topic:** [`node-rules`](bwd://topic/node-rules)

<a id="troubleshooting-designer-jsonata-syntax-invalid"></a>

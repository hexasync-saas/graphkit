<!-- Canonical source: bwd://docs/troubleshooting; section 86 -->
### `DESIGNER_JSONATA_FUNCTION_UNSUPPORTED`

**Symptom:** An expression calls a function that is not allowed here; rewrite it using supported functions.

**Cause:** The parsed JSONata AST uses executable features outside the evaluator's closed subset: for example a non-allowlisted or indirect/free-variable function, lambda, partial application, transform, tuple/focus/index stage, unsupported pipeline application, an alias that shadows or calls a built-in, or toMillis/fromMillis with anything other than one direct argument.

**What to change:** Rewrite the expression to use only the direct built-in calls and supported path/operator subset documented by the node-rules topic. Remove lambdas, partials, transforms, tuple/focus/index stages, free/indirect function calls and built-in aliases; call toMillis or fromMillis directly with exactly one argument and do not invoke them through a pipeline.

**Related Guidelines topic:** [`node-rules`](bwd://topic/node-rules)

<a id="troubleshooting-designer-jsonata-output-invalid"></a>

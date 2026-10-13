<!-- Canonical source: bwd://docs/troubleshooting; section 87 -->
### `DESIGNER_JSONATA_OUTPUT_INVALID`

**Symptom:** An expression produced a result the designer cannot use, so a default appearance was applied instead.

**Cause:** A JSONata rule either threw a non-memory evaluation error or returned a value that is not null and not an admitted classification object. An admitted match must be a plain record containing shapeId and only shapeId, contentKey, styleKey, connectivityKey, and semanticRole as non-empty valid-Unicode strings of at most 16,384 code units; shapeId must also name a declared profile shape. Missing evaluator outcomes are likewise treated as invalid output unless the response was explicitly output-truncated.

**What to change:** Fix the expression so it completes without throwing and returns null for no match or a plain object with a declared shapeId and only the five published string fields. Remove arrays, unknown keys, non-string/empty/overlong/invalid-Unicode values, and undeclared shape ids. A blank contentKey is ignored rather than selected, so return a nonblank contentKey when content is intended.

**Related Guidelines topic:** [`node-rules`](bwd://topic/node-rules)

<a id="troubleshooting-designer-jsonata-output-limit-exceeded"></a>

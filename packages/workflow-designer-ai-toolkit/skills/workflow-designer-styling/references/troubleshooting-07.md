<!-- Canonical source: bwd://docs/troubleshooting; section 7 -->
### `DESIGNER_PROFILE_INVALID_INPUT`

**Symptom:** The profile you supplied is not a valid profile document, so nothing was applied.

**Cause:** The value at the diagnostic path fails a concrete DesignerProfile v1 grammar or domain check: examples include using the wrong record/array/scalar type, an empty or invalid-Unicode identifier, an invalid enum or boolean/integer, an out-of-range shape dimension, an invalid theme token/style value, an initial shape size outside its bounds, or unequal square/circle axes. The producer rejects the whole candidate rather than applying part of it.

**What to change:** Use the diagnostic path and safeMessage to replace that value with the required v1 form. In particular, use ordinary records/arrays, non-empty valid-Unicode identifiers, the published enum/token domains, finite in-range dimensions, fixed or resizable shape sizing, initial dimensions inside their bounds, and equal axes/bound pairs for square or circle shapes; then compile the corrected candidate again.

**Related Guidelines topic:** [`customization`](bwd://topic/customization)

<a id="troubleshooting-designer-profile-missing-field"></a>

<!-- Canonical source: bwd://docs/troubleshooting; section 12 -->
### `DESIGNER_PROFILE_NON_JSON_VALUE`

**Symptom:** A profile value cannot be written out as plain data; use only text, numbers, lists, and records.

**Cause:** The value cannot be represented as canonical inert JSON. Producers use this code for undefined/function/symbol/bigint values, non-finite numbers, symbol keys, non-enumerable fields, and sparse, named, or non-canonically indexed array entries.

**What to change:** Replace the reported value with null, a boolean, a finite number, a string, a dense ordinary array, or an ordinary string-keyed record. Remove symbol/non-enumerable/named array properties and fill or remove array holes before retrying.

**Related Guidelines topic:** [`customization`](bwd://topic/customization)

<a id="troubleshooting-designer-profile-cyclic-value"></a>

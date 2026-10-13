<!-- Canonical source: bwd://docs/troubleshooting; section 54 -->
### `DESIGNER_PROFILE_YAML_MALFORMED`

**Symptom:** The profile text could not be parsed; fix the formatting before importing it again.

**Cause:** The import is not a readable Uint8Array containing exactly one valid UTF-8 YAML 1.2 document, or parsing found a syntax error or warning, an unsupported explicit YAML version, a duplicate mapping key, a non-string mapping key, or another value that cannot be converted to the profile's inert JSON form.

**What to change:** Supply exactly one UTF-8 YAML 1.2 document in a real Uint8Array. Correct the location identified by the diagnostic path and, when present, safeDetails.parserCode and its offsets; remove duplicate keys, use string mapping keys, and resolve every parser error or warning before preparing the import again.

**Related Guidelines topic:** [`import-export`](bwd://topic/import-export)

<a id="troubleshooting-designer-profile-yaml-alias-forbidden"></a>

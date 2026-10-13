<!-- Canonical source: bwd://docs/troubleshooting; section 16 -->
### `DESIGNER_PROFILE_STRING_LIMIT_EXCEEDED`

**Symptom:** A piece of text in the profile is longer than the fixed length limit; shorten it.

**Cause:** A profile string, record key, theme ID/parent candidate, or YAML scalar is longer than the fixed 16,384-code-unit profile string limit at the reported path or source offset.

**What to change:** Shorten the exact key or value to at most 16,384 JavaScript string code units while preserving its required non-empty/valid-Unicode grammar. The compiler does not truncate author input, so an unchanged retry is invalid.

**Related Guidelines topic:** [`customization`](bwd://topic/customization)

<a id="troubleshooting-designer-profile-collection-limit-exceeded"></a>

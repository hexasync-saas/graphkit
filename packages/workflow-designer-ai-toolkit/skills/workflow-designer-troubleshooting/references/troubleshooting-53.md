<!-- Canonical source: bwd://docs/troubleshooting; section 53 -->
### `DESIGNER_PROFILE_PORTABLE_FIELD_FORBIDDEN`

**Symptom:** A field that only makes sense on this machine appeared in a profile meant to be shared.

**Cause:** A profile being exported or prepared for import contains a non-array object field whose punctuation-insensitive name matches a runtime-only field such as callback, component, css, function, hostClass, hostCode, html, markup, module, rawCss, rawHtml, rawMarkup, script, or stylesheet. Direct identifier keys in the root shapes, themes, and tokens registries are exempt, but values below them are still checked.

**What to change:** Use the diagnostic path to remove the runtime-only field from the portable profile and keep that host behavior outside the profile. Do not merely respell the field with punctuation or case changes, because the portability check normalizes those differences.

**Related Guidelines topic:** [`import-export`](bwd://topic/import-export)

<a id="troubleshooting-designer-profile-yaml-malformed"></a>

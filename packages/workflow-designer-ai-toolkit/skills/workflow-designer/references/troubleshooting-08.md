<!-- Canonical source: bwd://docs/troubleshooting; section 8 -->
### `DESIGNER_PROFILE_MISSING_FIELD`

**Symptom:** A field the profile is required to declare was absent, so the profile was rejected.

**Cause:** A required field has no own property descriptor at the reported path. This covers required root, metadata, shape, sizing, rule, and other closed-profile fields; a custom theme with no parentId is also reported this way.

**What to change:** Add the exact field named by the diagnostic path as an own enumerable data property with a valid value. Do not supply it through inheritance or a getter; for a custom theme, set parentId to exactly one built-in or declared custom theme ID.

**Related Guidelines topic:** [`customization`](bwd://topic/customization)

<a id="troubleshooting-designer-profile-unknown-field"></a>

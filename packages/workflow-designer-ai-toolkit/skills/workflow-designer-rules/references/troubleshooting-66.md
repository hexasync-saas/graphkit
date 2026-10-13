<!-- Canonical source: bwd://docs/troubleshooting; section 66 -->
### `DESIGNER_BUNDLE_PROFILE_MEMBER_MISSING`

**Symptom:** This kind of bundle must include a profile file, and none was present.

**Cause:** A profile-only or complete bundle contains no canonical designer.yaml profile member. Samples-only bundles do not require one.

**What to change:** Add exactly one member with path designer.yaml, section profile, and a valid portable profile value, or declare samples-only when the bundle intentionally contains no profile.

**Related Guidelines topic:** [`import-export`](bwd://topic/import-export)

<a id="troubleshooting-designer-bundle-member-duplicate"></a>

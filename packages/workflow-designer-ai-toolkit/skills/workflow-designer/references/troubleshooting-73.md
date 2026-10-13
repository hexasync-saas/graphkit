<!-- Canonical source: bwd://docs/troubleshooting; section 73 -->
### `DESIGNER_BUNDLE_STATE_LIMIT_EXCEEDED`

**Symptom:** Merging the imported parts would push your work past its size limits, so the import stopped.

**Cause:** After replacing the sections selected by the bundle kind and retaining the other active sections, the prospective combined state fails the inert-data boundary: more than 50,000 total values, depth greater than 64, an overlong or lone-surrogate string/key, a non-finite number, a non-data/accessor property, or another non-JSON value.

**What to change:** Reduce or flatten the imported profile/samples and remove invalid non-inert values so the merged active state stays within 50,000 values and depth 64 with bounded valid-Unicode strings/keys and finite JSON numbers. Account for the active section retained by profile-only or samples-only imports, not just the incoming section.

**Related Guidelines topic:** [`import-export`](bwd://topic/import-export)

<a id="troubleshooting-designer-bundle-kind-members-invalid"></a>

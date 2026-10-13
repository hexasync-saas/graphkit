<!-- Canonical source: bwd://docs/troubleshooting; section 65 -->
### `DESIGNER_BUNDLE_MEMBER_PATH_UNSAFE`

**Symptom:** A file inside the bundle uses a path that is not allowed, so the bundle was refused.

**Cause:** A member does not have the one admitted path/section pairing: designer.yaml with section profile, or samples/<id>.yaml with section sample and a safe canonical ID. Sample IDs must be nonblank trimmed NFC text without slashes, backslashes, NUL/control/format characters, credential-shaped text, dot identities, lone surrogates, or overlong text.

**What to change:** Use designer.yaml only for the profile member. Put each sample under exactly samples/<sample-id>.yaml with section sample and choose an admitted sample ID; do not use absolute paths, traversal segments, nested sample paths, alternate extensions, or a mismatched section.

**Related Guidelines topic:** [`import-export`](bwd://topic/import-export)

<a id="troubleshooting-designer-bundle-profile-member-missing"></a>

<!-- Canonical source: bwd://docs/troubleshooting; section 269 -->
### `DESIGNER_PROFILE_FOLDER_UNSUPPORTED`

**Symptom:** This browser cannot open folders directly; use ordinary import and export instead.

**Cause:** The browser is in a secure context but does not expose the directory-picker capability required by the direct folder adapter.

**What to change:** Use canonical import and export instead, or open the designer in a browser that supports the directory picker. Retrying in the same unsupported runtime does not add the capability.

**Related Guidelines topic:** [`storage`](bwd://topic/storage)

<a id="troubleshooting-designer-profile-folder-picker-cancelled"></a>

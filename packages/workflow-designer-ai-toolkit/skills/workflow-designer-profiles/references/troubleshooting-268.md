<!-- Canonical source: bwd://docs/troubleshooting; section 268 -->
### `DESIGNER_PROFILE_FOLDER_INSECURE_CONTEXT`

**Symptom:** Folder access needs a secure page; use ordinary import and export instead on this one.

**Cause:** The browser profile-folder adapter is running outside a secure context, where direct folder access is deliberately unavailable.

**What to change:** Use canonical import and export on this page, or reopen the designer in a secure context before requesting direct folder access.

**Related Guidelines topic:** [`storage`](bwd://topic/storage)

<a id="troubleshooting-designer-profile-folder-unsupported"></a>

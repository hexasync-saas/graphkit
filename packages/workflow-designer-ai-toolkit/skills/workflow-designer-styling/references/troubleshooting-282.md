<!-- Canonical source: bwd://docs/troubleshooting; section 282 -->
### `DESIGNER_PROFILE_FOLDER_WRITE_PERMISSION_DENIED`

**Symptom:** Permission to write into the chosen folder was not granted, so nothing was saved there.

**Cause:** The browser write wrapper's readwrite permission query or request did not return granted, or the permission call threw, so it refused the save or write-bearing conflict/recovery action before invoking the atomic session.

**What to change:** Grant readwrite permission and repeat the pending save or resolution. If a conflict or recovery was already open, continue its preserved actions rather than starting over; reload remains a read-only action.

**Related Guidelines topic:** [`storage`](bwd://topic/storage)

<a id="troubleshooting-designer-profile-folder-write-unsupported"></a>

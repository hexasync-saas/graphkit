<!-- Canonical source: bwd://docs/troubleshooting; section 271 -->
### `DESIGNER_PROFILE_FOLDER_PERMISSION_DENIED`

**Symptom:** Permission to read the chosen folder was not granted, so its contents could not be loaded.

**Cause:** The selected directory handle's read permission query or request did not return granted, or the permission call threw, so the adapter did not enumerate the folder.

**What to change:** Grant read permission to the selected profile folder and open it again; until permission is granted, the adapter keeps the last valid workspace.

**Related Guidelines topic:** [`storage`](bwd://topic/storage)

<a id="troubleshooting-designer-profile-folder-member-invalid"></a>

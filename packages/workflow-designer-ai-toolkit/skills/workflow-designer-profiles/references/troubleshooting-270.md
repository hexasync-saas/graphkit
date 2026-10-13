<!-- Canonical source: bwd://docs/troubleshooting; section 270 -->
### `DESIGNER_PROFILE_FOLDER_PICKER_CANCELLED`

**Symptom:** You closed the folder chooser without picking a folder, so nothing was opened.

**Cause:** The directory picker rejected or threw before returning a folder handle, so the adapter retained the last valid folder and opened nothing.

**What to change:** Run the folder-open action again and complete the chooser by selecting a folder. No profile data change is required.

**Related Guidelines topic:** [`storage`](bwd://topic/storage)

<a id="troubleshooting-designer-profile-folder-permission-denied"></a>

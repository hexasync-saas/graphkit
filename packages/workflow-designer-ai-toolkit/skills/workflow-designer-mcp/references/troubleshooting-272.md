<!-- Canonical source: bwd://docs/troubleshooting; section 272 -->
### `DESIGNER_PROFILE_FOLDER_MEMBER_INVALID`

**Symptom:** One of the files you asked to save does not belong in a profile folder.

**Cause:** The selected handle was not a directory, or a folder/save candidate contained a non-canonical, duplicate, malformed, or unsafe member instead of the closed profile-folder layout.

**What to change:** Choose a directory and remove or rename the reported invalid member so the candidate contains unique canonical paths only: designer.yaml at the root and files beneath rules, samples, or themes. Then open or save again.

**Related Guidelines topic:** [`storage`](bwd://topic/storage)

<a id="troubleshooting-designer-profile-folder-member-missing"></a>

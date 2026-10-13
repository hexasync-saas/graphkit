<!-- Canonical source: bwd://docs/troubleshooting; section 273 -->
### `DESIGNER_PROFILE_FOLDER_MEMBER_MISSING`

**Symptom:** A file every profile folder must contain was missing from what you asked to save.

**Cause:** Canonicalization completed its path checks but found no root designer.yaml, which is the required profile workspace member.

**What to change:** Add a readable designer.yaml at the folder root and retry the open or save. Repeating the candidate without that file cannot succeed.

**Related Guidelines topic:** [`storage`](bwd://topic/storage)

<a id="troubleshooting-designer-profile-folder-read-failed"></a>

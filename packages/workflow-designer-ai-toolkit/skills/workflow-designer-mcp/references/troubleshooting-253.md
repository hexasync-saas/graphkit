<!-- Canonical source: bwd://docs/troubleshooting; section 253 -->
### `DESIGNER_LOCAL_WORKSPACE_INPUT_INVALID`

**Symptom:** What you asked to save into the workspace is not in an acceptable form.

**Cause:** The IndexedDB store rejected the request before any transaction because the workspace id was blank, the expected revision was not null or a non-negative safe integer, or the workspace state was not valid, plain, owned, structured-cloneable data with admissible profiles, workflows, designs, imports, samples, and handles.

**What to change:** Supply a non-blank workspace id, use null or the current non-negative safe-integer revision, and rebuild the state as valid plain cloneable workspace data. Retrying the same rejected value cannot succeed.

**Related Guidelines topic:** [`storage`](bwd://topic/storage)

<a id="troubleshooting-designer-local-workspace-commit-failed"></a>

<!-- Canonical source: bwd://docs/troubleshooting; section 231 -->
### `DESIGNER_CONTENT_REGISTRATION_INCOMPATIBLE`

**Symptom:** Registered inline content does not fit what this step expects, so it was not shown.

**Cause:** The selected key exists, but the renderer cannot admit its registry or registration: it is not an inspectable object with own data properties, schemaVersion is not 1, adapter does not exactly match react/vue/vanilla, slots is not an object, slot reflection fails, no published slot contains an adapter-native implementation, or lifecycle-property reflection fails. React and Vanilla admit function-valued slots; Vue admits component functions or objects.

**What to change:** Replace the selected entry named by safeDetails.contentKey with a schemaVersion 1 registration whose adapter exactly matches the mounted renderer and whose own slots data property contains at least one of full-content, leading-icon, trailing-icon, eyebrow, title, body, badges, or footer with the correct adapter-native value. Supply onLifecycle as an ordinary function if used. Do not substitute a different registry key or rely on an inherited/accessor property: lookup is exact and own-property based, and it does not fall through to a lower-precedence content key.

**Related Guidelines topic:** [`inline-content`](bwd://topic/inline-content)

<a id="troubleshooting-designer-content-render-failed"></a>

<!-- Canonical source: bwd://docs/troubleshooting; section 230 -->
### `DESIGNER_CONTENT_REGISTRATION_MISSING`

**Symptom:** The step asks for custom inline content that has not been registered, so nothing can be shown.

**Cause:** A node has a resolved shape and an exact content key selected by the inline, custom-rule, shape, or global fallback precedence, but the active renderer received no content registry or that registry has no own property for the selected key. The lookup therefore keeps the built-in text fallback and does not try a shadowed lower-precedence key.

**What to change:** Read safeDetails.contentKey and add that exact key to the active renderer's content registry (ReactWorkflowContentRegistry, VueWorkflowContentRegistry, or VanillaWorkflowContentRegistry), using a schemaVersion 1 registration for the matching adapter with at least one supported slot. If custom content was not intended, remove or correct the winning inline/custom/shape/fallback key (and any unwanted lower-precedence candidate) and recompile the scene so no invalid delivery is selected; retrying the unchanged lookup cannot resolve a missing registration.

**Related Guidelines topic:** [`inline-content`](bwd://topic/inline-content)

<a id="troubleshooting-designer-content-registration-incompatible"></a>

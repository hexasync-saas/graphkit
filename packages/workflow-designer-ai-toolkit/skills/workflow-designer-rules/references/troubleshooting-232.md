<!-- Canonical source: bwd://docs/troubleshooting; section 232 -->
### `DESIGNER_CONTENT_RENDER_FAILED`

**Symptom:** Custom inline content failed while being drawn, so the step fell back to its plain appearance.

**Cause:** The selected registration passed lookup, but the adapter-native implementation for safeDetails.slot failed while being drawn. React reports an error caught by ReactContentErrorBoundary, Vue reports an error captured by VueContentSlot, and Vanilla reports either a thrown error or a return value that is neither a DOM Node nor a disposable. Lifecycle-observer exceptions are swallowed separately and do not produce this code.

**What to change:** Fix or replace the implementation at safeDetails.contentKey and safeDetails.slot so it renders without throwing; a Vanilla implementation must return a DOM Node or an object with dispose(). Update the renderer with a new registration/implementation reference so the failed boundary or retained failure is reset, or remove that slot/content selection to use the built-in visible fallback. Retrying the unchanged failed identity or expecting a lower-precedence content key to run is not supported.

**Related Guidelines topic:** [`inline-content`](bwd://topic/inline-content)


<a id="troubleshooting-topic-playground"></a>

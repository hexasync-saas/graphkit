<!-- Canonical source: bwd://docs/troubleshooting; section 24 -->
### `DESIGNER_PROFILE_THEME_PARENT_MULTIPLE`

**Symptom:** A custom theme names more than one parent theme, but each theme may inherit from exactly one.

**Cause:** A custom theme's parentId was supplied as an array containing more than one validated parent candidate. Theme inheritance is single-parent; parentId is not a parent list.

**What to change:** Replace the parentId array with exactly one non-empty valid-Unicode string naming light, dark, or one declared custom theme. Do not retry with a one-element array—the implemented contract requires the scalar string itself.

**Related Guidelines topic:** [`customization`](bwd://topic/customization)

<a id="troubleshooting-designer-profile-theme-inheritance-cycle"></a>

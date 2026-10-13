<!-- Canonical source: bwd://docs/troubleshooting; section 26 -->
### `DESIGNER_THEME_STYLE_NOT_PROJECTED`

**Symptom:** A legal authored theme region or property has no rendered effect. The profile remains usable; inspect the warning’s declaration path, region, property and product-owned reason before changing the styling.

**Cause:** A legal declaration has no current rendered effect. The producer warns once for any authored minimap, controls, diagnosticWarning, or diagnosticConflict region (even an empty record), and warns per property when canvasGrid, selection, focus, or connectionMarker contains a published property outside that region's honored set. It diagnoses declarations in inactive themes and overridden ancestors too; the compiled profile remains usable.

**What to change:** Inspect safeDetails.region, optional safeDetails.property, and reason. Remove the inert declaration or move the intended style to a projecting region/property combination: canvasGrid honors color/borderWidth/opacity; selection and focus honor borderColor/borderStyle/borderWidth/opacity; connectionMarker honors color/strokeColor/strokeWidth/opacity. No unchanged retry or authored value can make a named non-projecting region render—the product must first add that surface/projector if that exact effect is required.

**Related Guidelines topic:** [`customization`](bwd://topic/customization)


<a id="troubleshooting-topic-onboarding"></a>

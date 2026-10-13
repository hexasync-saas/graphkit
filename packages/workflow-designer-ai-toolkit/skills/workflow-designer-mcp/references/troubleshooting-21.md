<!-- Canonical source: bwd://docs/troubleshooting; section 21 -->
### `DESIGNER_PROFILE_STYLE_PROPERTY_UNSUPPORTED`

**Symptom:** A theme sets a styling property that is not part of the portable, published styling vocabulary.

**Cause:** A key inside a declared theme style region is not in the closed portable DESIGNER_THEME_STYLE_PROPERTIES vocabulary. A globally valid property that the selected region does not project is accepted and instead produces DESIGNER_THEME_STYLE_NOT_PROJECTED.

**What to change:** Remove the reported property or rename it to an exact published DESIGNER_THEME_STYLE_PROPERTIES key, and give it a value in that property's implemented numeric, enum, paint, font, or dash-array domain. If the key is published but unsuitable for the region, move it to a region that honors it rather than inventing a property name.

**Related Guidelines topic:** [`customization`](bwd://topic/customization)

<a id="troubleshooting-designer-profile-theme-unsupported"></a>

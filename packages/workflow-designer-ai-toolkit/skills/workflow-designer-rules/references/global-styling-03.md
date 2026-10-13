<!-- Canonical source: bwd://docs/global-styling; section 3 -->
## Inheritance and validation

`ResolvedDesignerTheme` is a recursively frozen `{ id, tokens, styles }` snapshot. Each custom theme has exactly one `parentId`; every chain ends at built-in `light` or `dark`. Resolution walks root to leaf: token keys replace their ancestor values, while styles merge independently by region and property, so a child property does not erase sibling properties inherited in the same region.

```json
{
  "base": {
    "parentId": "dark",
    "tokens": { "node.radius": 8 },
    "styles": { "node": { "borderColor": "#334155", "borderWidth": 1 } }
  },
  "operations": {
    "parentId": "base",
    "tokens": { "node.radius": 12 },
    "styles": { "node": { "borderWidth": 3 }, "nodeTitle": { "color": "#e2e8f0" } }
  }
}
```

Resolving `operations` keeps all `dark` defaults, resolves `node.radius` to 12, and resolves `node` to `{ borderColor: "#334155", borderWidth: 3 }` plus `nodeTitle.color`. Validation rejects unsupported active or shadowing theme IDs with `DESIGNER_PROFILE_THEME_UNSUPPORTED`, missing parents with `DESIGNER_PROFILE_THEME_PARENT_MISSING`, multiple parents with `DESIGNER_PROFILE_THEME_PARENT_MULTIPLE`, cycles with `DESIGNER_PROFILE_THEME_INHERITANCE_CYCLE`, unknown style properties with `DESIGNER_PROFILE_STYLE_PROPERTY_UNSUPPORTED`, and unknown regions or token keys with `DESIGNER_PROFILE_UNKNOWN_FIELD`. Invalid values use `DESIGNER_PROFILE_INVALID_INPUT` unless a published limit-specific code applies. A missing required `parentId` is separately `DESIGNER_PROFILE_MISSING_FIELD`; malformed/non-record input remains an invalid-input error rather than an inheritance rejection.


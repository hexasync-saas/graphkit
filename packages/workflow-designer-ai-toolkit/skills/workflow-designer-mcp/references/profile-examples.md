# Canonical profile examples

Source: bwd://examples/profiles

## connectivity

Provides a complete safe DesignerProfile v1 that compiles before any optional theme, rule, content, canvas, or sample-workflow customization is added.

Declares complete enabled visual connection rules over source and target shape ids without inventing graph edges.

```yaml
schemaVersion: 1
metadata:
  id: starter
  name: Starter profile
activeThemeId: light
themes: {}
tokens: {}
shapes:
  action:
    geometry: rectangle
    sizing:
      mode: fixed
      width: 240
      height: 96
  default:
    geometry: rectangle
    sizing:
      mode: fixed
      width: 240
      height: 96
  source:
    geometry: rectangle
    sizing:
      mode: fixed
      width: 240
      height: 96
  target:
    geometry: rectangle
    sizing:
      mode: fixed
      width: 240
      height: 96
  unknown:
    geometry: rectangle
    sizing:
      mode: fixed
      width: 240
      height: 96
nodeRules: []
connectivityRules:
  - id: source-to-target
    enabled: true
    priority: 20
    selector:
      sourceShapeId: source
      targetShapeId: target
    appearance:
      color: "#2563eb"
      edge:
        path: smooth-step
        stroke: dashed
      marker:
        form: closed-triangle
        placement: end
      sourceHandle:
        form: circle
      targetHandle:
        form: square
canvas: {}
sampleWorkflows: []

```

## inline-content

Provides a complete safe DesignerProfile v1 that compiles before any optional theme, rule, content, canvas, or sample-workflow customization is added.

Names the inert exact registry key selected only when inline, matching custom rule, and shape content keys are absent. Delivery and registry lookup require a resolved shape; without one, the selected four-entry trace remains but there is no delivery or registration diagnostic. With a resolved shape, a selected missing, incompatible, or failing registration uses visible text fallback and does not retry lower-precedence candidates.

Associates a portable shape declaration with an inert exact registry key while executable renderer values stay in the trusted host-owned content registry. URL-, markup-, template-, import-, and network-looking keys are not interpreted by designer-owned rendering.

```yaml
schemaVersion: 1
metadata:
  id: starter
  name: Starter profile
activeThemeId: light
fallbackContentKey: summary
themes: {}
tokens: {}
shapes:
  action:
    geometry: rectangle
    sizing:
      mode: fixed
      width: 240
      height: 96
    contentKey: summary
  default:
    geometry: rectangle
    sizing:
      mode: fixed
      width: 240
      height: 96
    contentKey: summary
  source:
    geometry: rectangle
    sizing:
      mode: fixed
      width: 240
      height: 96
    contentKey: summary
  target:
    geometry: rectangle
    sizing:
      mode: fixed
      width: 240
      height: 96
    contentKey: summary
  unknown:
    geometry: rectangle
    sizing:
      mode: fixed
      width: 240
      height: 96
    contentKey: summary
nodeRules: []
connectivityRules: []
canvas: {}
sampleWorkflows: []

```

## node-rules

Provides a complete safe DesignerProfile v1 that compiles before any optional theme, rule, content, canvas, or sample-workflow customization is added.

Declares complete enabled simple or JSONata classification rules using the published DesignerNodeRuleDeclaration grammar.

```yaml
schemaVersion: 1
metadata:
  id: starter
  name: Starter profile
activeThemeId: light
themes: {}
tokens: {}
shapes:
  action:
    geometry: rectangle
    sizing:
      mode: fixed
      width: 240
      height: 96
  default:
    geometry: rectangle
    sizing:
      mode: fixed
      width: 240
      height: 96
  source:
    geometry: rectangle
    sizing:
      mode: fixed
      width: 240
      height: 96
  target:
    geometry: rectangle
    sizing:
      mode: fixed
      width: 240
      height: 96
  unknown:
    geometry: rectangle
    sizing:
      mode: fixed
      width: 240
      height: 96
nodeRules:
  - id: http
    enabled: true
    priority: 10
    matcher:
      displayType: http
    result:
      shapeId: action
      contentKey: summary
      semanticRole: network
  - id: jsonata-http
    enabled: true
    priority: 5
    classifier:
      language: jsonata
      expression: '{"shapeId":"action"}'
connectivityRules: []
canvas: {}
sampleWorkflows: []

```

## starter-profile

Provides a complete safe DesignerProfile v1 that compiles before any optional theme, rule, content, canvas, or sample-workflow customization is added.

```yaml
schemaVersion: 1
metadata:
  id: starter
  name: Starter profile
activeThemeId: light
themes: {}
tokens: {}
shapes:
  action:
    geometry: rectangle
    sizing:
      mode: fixed
      width: 240
      height: 96
  default:
    geometry: rectangle
    sizing:
      mode: fixed
      width: 240
      height: 96
  source:
    geometry: rectangle
    sizing:
      mode: fixed
      width: 240
      height: 96
  target:
    geometry: rectangle
    sizing:
      mode: fixed
      width: 240
      height: 96
  unknown:
    geometry: rectangle
    sizing:
      mode: fixed
      width: 240
      height: 96
nodeRules: []
connectivityRules: []
canvas: {}
sampleWorkflows: []

```

## tokens-and-shape

Provides a complete safe DesignerProfile v1 that compiles before any optional theme, rule, content, canvas, or sample-workflow customization is added.

Overrides published semantic token keys inside one theme declaration; numeric tokens take numbers, focus.ringStyle takes a published ring style, and every other token takes a bounded nonblank string.

Maps author-defined profile-local shape ids to closed declarations with required geometry and sizing. Geometry selects one of the ten published kinds; sizing is either fixed width/height or resizable initial dimensions with optional inclusive bounds. An optional contentKey is an inert host-registry key, not inline or executable content.

```yaml
schemaVersion: 1
metadata:
  id: starter
  name: Starter profile
activeThemeId: operations
themes:
  operations:
    parentId: light
    tokens:
      connection.strokeWidth: 2
      focus.ringStyle: solid
      node.background: "#0f172a"
      node.border: "#334155"
      node.radius: 12
tokens: {}
shapes:
  action:
    geometry: rectangle
    sizing:
      mode: fixed
      width: 240
      height: 96
  default:
    geometry: rectangle
    sizing:
      mode: fixed
      width: 240
      height: 96
  source:
    geometry: rectangle
    sizing:
      mode: fixed
      width: 240
      height: 96
  target:
    geometry: rectangle
    sizing:
      mode: fixed
      width: 240
      height: 96
  unknown:
    geometry: rectangle
    sizing:
      mode: fixed
      width: 240
      height: 96
nodeRules: []
connectivityRules: []
canvas: {}
sampleWorkflows: []

```

## theme

Provides a complete safe DesignerProfile v1 that compiles before any optional theme, rule, content, canvas, or sample-workflow customization is added.

Declares one custom theme by naming exactly one parentId — a built-in base or another custom theme — and overriding only published semantic tokens and style regions. Inheritance is single-parent and acyclic, and every chain must terminate at a built-in base; unknown regions, unknown style properties, a missing parent, two parents, or an inheritance cycle are rejected.

```yaml
schemaVersion: 1
metadata:
  id: starter
  name: Starter profile
activeThemeId: operations
themes:
  operations:
    parentId: dark
    styles:
      node:
        backgroundColor: "#0f172a"
        borderColor: "#334155"
        borderStyle: solid
        borderWidth: 2
      nodeTitle:
        color: "#e2e8f0"
        fontWeight: 600
tokens: {}
shapes:
  action:
    geometry: rectangle
    sizing:
      mode: fixed
      width: 240
      height: 96
  default:
    geometry: rectangle
    sizing:
      mode: fixed
      width: 240
      height: 96
  source:
    geometry: rectangle
    sizing:
      mode: fixed
      width: 240
      height: 96
  target:
    geometry: rectangle
    sizing:
      mode: fixed
      width: 240
      height: 96
  unknown:
    geometry: rectangle
    sizing:
      mode: fixed
      width: 240
      height: 96
nodeRules: []
connectivityRules: []
canvas: {}
sampleWorkflows: []

```

## layout

Provides a complete safe DesignerProfile v1 that compiles before any optional theme, rule, content, canvas, or sample-workflow customization is added.

Requires a bounded canonical JSON object. Profile validates JSON boundaries, captures own data properties without invoking accessors, lexicographically key-sorts, detaches, and deeply freezes it, but does not interpret layout semantics. Current Core omits canvas from WorkflowRendererScene and invokes Model initial layout with direction right, horizontalGap 96, verticalGap 56, workflowPadding 32, groupPadding 20, and maxOperations 250000, so React, Vue, and Vanilla receive no canvas field and canvas.direction does not configure layout. Model computeInitialLayout separately accepts only right or down as baseline layer placement; saved presentation positions are restored unless relayout is requested.

```yaml
schemaVersion: 1
metadata:
  id: starter
  name: Starter profile
activeThemeId: light
themes: {}
tokens: {}
shapes:
  action:
    geometry: rectangle
    sizing:
      mode: fixed
      width: 240
      height: 96
  default:
    geometry: rectangle
    sizing:
      mode: fixed
      width: 240
      height: 96
  source:
    geometry: rectangle
    sizing:
      mode: fixed
      width: 240
      height: 96
  target:
    geometry: rectangle
    sizing:
      mode: fixed
      width: 240
      height: 96
  unknown:
    geometry: rectangle
    sizing:
      mode: fixed
      width: 240
      height: 96
nodeRules: []
connectivityRules: []
canvas:
  authoringMetadata:
    gridLabel: sixteen-pixel-grid
    preferredDirection: right
sampleWorkflows: []

```

## semantic-tokens

Provides a complete safe DesignerProfile v1 that compiles before any optional theme, rule, content, canvas, or sample-workflow customization is added.

Overrides published semantic token keys inside one theme declaration; numeric tokens take numbers, focus.ringStyle takes a published ring style, and every other token takes a bounded nonblank string.

```yaml
schemaVersion: 1
metadata:
  id: starter
  name: Starter profile
activeThemeId: operations
themes:
  operations:
    parentId: light
    tokens:
      connection.strokeWidth: 2
      focus.ringStyle: solid
      node.background: "#0f172a"
      node.border: "#334155"
      node.radius: 12
tokens: {}
shapes:
  action:
    geometry: rectangle
    sizing:
      mode: fixed
      width: 240
      height: 96
  default:
    geometry: rectangle
    sizing:
      mode: fixed
      width: 240
      height: 96
  source:
    geometry: rectangle
    sizing:
      mode: fixed
      width: 240
      height: 96
  target:
    geometry: rectangle
    sizing:
      mode: fixed
      width: 240
      height: 96
  unknown:
    geometry: rectangle
    sizing:
      mode: fixed
      width: 240
      height: 96
nodeRules: []
connectivityRules: []
canvas: {}
sampleWorkflows: []

```

## node-template

Provides a complete safe DesignerProfile v1 that compiles before any optional theme, rule, content, canvas, or sample-workflow customization is added.

Expresses a reusable node template as published grammar only — one shape declaration plus the simple rule that selects it — because DesignerProfile/v1 has no separate template collection and inventing one would be a second contract.

```yaml
schemaVersion: 1
metadata:
  id: starter
  name: Starter profile
activeThemeId: light
themes: {}
tokens: {}
shapes:
  action:
    geometry: rectangle
    sizing:
      mode: fixed
      width: 240
      height: 96
  approval:
    geometry: hexagon
    sizing:
      mode: resizable
      initialWidth: 280
      initialHeight: 120
      minWidth: 180
      minHeight: 80
    contentKey: summary
  default:
    geometry: rectangle
    sizing:
      mode: fixed
      width: 240
      height: 96
  source:
    geometry: rectangle
    sizing:
      mode: fixed
      width: 240
      height: 96
  target:
    geometry: rectangle
    sizing:
      mode: fixed
      width: 240
      height: 96
  unknown:
    geometry: rectangle
    sizing:
      mode: fixed
      width: 240
      height: 96
nodeRules:
  - id: template-approval
    enabled: true
    priority: 30
    matcher:
      displayType: approval
    result:
      shapeId: approval
      contentKey: summary
      semanticRole: decision
    description: Selects the approval node template for approval display types.
connectivityRules: []
canvas: {}
sampleWorkflows: []

```

## diagnostic-fix

Provides a complete safe DesignerProfile v1 that compiles before any optional theme, rule, content, canvas, or sample-workflow customization is added.

Resolves DESIGNER_CONNECTIVITY_RULE_MULTI_MATCH by giving each rule a distinct priority and a selector that cannot tie on endpoint specificity, instead of leaving two equally specific equal-priority rules to be reported as a stable conflict.

```yaml
schemaVersion: 1
metadata:
  id: starter
  name: Starter profile
activeThemeId: light
themes: {}
tokens: {}
shapes:
  action:
    geometry: rectangle
    sizing:
      mode: fixed
      width: 240
      height: 96
  default:
    geometry: rectangle
    sizing:
      mode: fixed
      width: 240
      height: 96
  source:
    geometry: rectangle
    sizing:
      mode: fixed
      width: 240
      height: 96
  target:
    geometry: rectangle
    sizing:
      mode: fixed
      width: 240
      height: 96
  unknown:
    geometry: rectangle
    sizing:
      mode: fixed
      width: 240
      height: 96
nodeRules: []
connectivityRules:
  - id: source-to-target-primary
    enabled: true
    priority: 30
    selector:
      sourceShapeId: source
      targetShapeId: target
    appearance:
      color: "#2563eb"
      edge:
        path: smooth-step
        stroke: solid
      marker:
        form: closed-triangle
        placement: end
      sourceHandle:
        form: circle
      targetHandle:
        form: square
    description: Highest priority, both endpoints selected, so it cannot tie with the single-endpoint rule.
  - id: source-to-anything-fallback
    enabled: true
    priority: 10
    selector:
      sourceShapeId: source
    appearance:
      color: "#64748b"
      edge:
        path: straight
        stroke: dashed
      marker:
        form: none
        placement: end
      sourceHandle:
        form: circle
      targetHandle:
        form: circle
    description: Lower priority and one endpoint less specific, so precedence is deterministic.
canvas: {}
sampleWorkflows: []

```

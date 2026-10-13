---
title: Workflow Designer Visual Design
status: approved
updated: 2026-09-24
scope: accurate but scope-limited - see "Scope note - 2026-10-05"
scope_note: 2026-10-05
---

# Workflow Designer Visual Design

> **Graphkit ownership/entry correction 2026-10-13:** this canvas contract belongs to the standalone Graphkit product, not Templates. The standalone playground retains its completed design studios and vanilla app rendering; library renderer parity remains separate. Agent users choose independent plugin/skills/MCP routes; VS Code users optionally get the same capabilities bundled in the own extension. No IDE-only prerequisite or rebuilt design surface is introduced. Preserve existing keyboard/focus and file-permission/conflict behavior.


> **Scope note - 2026-10-05.** This document is **accurate but scope-limited**. It predates Designer
> Profile. It remains the authority for canvas anatomy and its four explicit exclusions, workflow
> hierarchy, fallback node content and the semantic node regions, routes (the five route rules, the
> five conditional label families, and crossings that cannot be mistaken for joins), selection and the
> five host callbacks (`onNodeClick`, `onEdgeClick`, `onNodeDoubleClick`, `onNodeResize`,
> `onNodeDrag` - all shipped), editing presentation, accessibility (shipped in
> `workflow-designer-model/src/workflowNavigation.ts` and
> `workflow-designer-playground/src/accessiblePlaygroundNavigation.ts`), responsive behavior, and the
> seven empty and error states.
>
> It says **nothing** about Designer Profile, themes, visual tokens, shapes, node rules or
> connectivity - the half of the product built after 2026-09-24. That half is inventoried from code in
> `planning-artifacts/documentation-scope-extraction-2026-10-05.md` §(e) G1-G9; use that, not silence
> here, as its source.
>
> This is a statement about **coverage, not accuracy**. No claim in this document has been found false
> at HEAD `033e426`, so the status stays `approved` and is deliberately **not** `superseded`; the
> `superseded` grade in `planning-artifacts/documentation-readiness-assessment-2026-10-05.md` is a
> charge of silence, not of falsehood. Statements that were actually false live in `epics.md`
> UX-DR3 / UX-DR9 / UX-DR10 / UX-DR17, each now carrying a dated supersession note there.

> **Documentation delivery note - 2026-10-09.** Consumer guidance is authored as documents and
> delivered through the existing MCP knowledge surface or shipped files. This visual design does not
> require a separate Guidelines application, a rebuilt playground, mandatory screenshot capture, or
> host-probe UI. Existing product surfaces are subjects of the documentation, not implementation work
> owned by the documentation stories.

## Design principle

The canvas makes workflow execution paths easy to scan while staying visually neutral enough for host applications. The designer visualizes only the workflow it receives. Product-specific details belong in registered node renderers, drawers, and host actions.

## Canvas anatomy

- A compact workflow navigator shows the current parent-to-sub-workflow path.
- The main canvas renders steps, decision nodes, route labels, and optional nested-workflow groups.
- A small diagnostics surface reports unresolved or ambiguous routes.
- Optional controls expose zoom, fit, relayout, reset design, and editing mode.
- Host-provided panels or drawers sit outside the generic canvas.

The designer does not include a profile inspector, relationship explorer, provenance browser, or business-object editor.

## Workflow hierarchy

The root workflow opens by default. A sub-workflow may appear as a collapsed group, expandable region, or navigable child view depending on host configuration. In every form, the breadcrumb/path uses resolved workflow identities and the same design key.

Expansion and collapse are presentation state and round-trip through WorkflowDesign.

## Nodes

The fallback node shows:

- name;
- optional type, displayType, or provider label;
- compact identity when useful;
- routing/diagnostic indicators.

Decision nodes use a recognizable decision shape or marker, but IF and SWITCH source syntax remains a data concern. Custom nodes receive the source step and may render domain-specific content. They must preserve focus, selection, disabled-action, and diagnostic affordances.

## Routes

- Ordinary routes are visually quiet.
- True/false, success/failed, case/default, cancelled, and failure routes carry readable labels.
- Parallel edges are separated.
- Crossings are explicit and cannot be mistaken for joins.
- Missing targets terminate in a diagnostic marker rather than a fabricated node.

Condition expressions may be shown as optional labels or tooltips, but the designer does not evaluate them.

## Selection and host actions

Selection is internal visual state. Node click, double-click, edge click, drag, and resize callbacks are available only when the host registers them. A node should not display an edit affordance that has no registered host action.

This mirrors existing Dashboard behavior: one surface may register node click to open details while another renders the same workflow without a click action.

## Editing presentation

When editing is enabled, users can move and resize nodes, adjust supported edge waypoints, collapse nested workflows, and change allowed presentation values. These actions change WorkflowDesign only.

Saving the workflow definition, editing step business data, or executing the workflow is outside the designer.

## Accessibility

- Every node and route is keyboard reachable.
- Focus order follows workflow reading order, with a documented fallback for cycles.
- Branch meaning is available in text, not color alone.
- Zoom and pan have keyboard alternatives.
- Motion respects reduced-motion preferences.
- Custom renderers inherit required focus and contrast states.
- Diagnostics are announced without forcing focus changes.

## Responsive behavior

The canvas fills its container. Toolbars collapse before the workflow content does. Small surfaces may switch nested workflows to navigation mode instead of rendering every group simultaneously. Applied positions remain stable across container changes unless layout is requested.

## Empty and error states

- Empty steps: show an empty workflow message and keep host controls available.
- Missing identity: show a blocking diagnostic for the affected workflow or step.
- Missing route target: render the valid remainder and a route diagnostic.
- Ambiguous syntax: request or honor an explicit routing reader; do not guess silently.
- Unsupported input shape or reflection failure: keep the last valid view, show a stable diagnostic, and never expose a raw runtime exception as the user-facing state.
- Malformed, wrong-version, or wrong-path design snapshot: reject it atomically, keep the workflow visible with its unchanged current/default design, and report the reason.
- Valid snapshot with stale topology identities: apply matching presentation, keep defaults for current identities absent from the snapshot, and report stale entries as ignored.

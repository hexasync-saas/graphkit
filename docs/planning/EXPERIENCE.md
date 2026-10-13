---
title: Workflow Designer Experience
status: approved
updated: 2026-09-24
scope: accurate but scope-limited - see "Scope note - 2026-10-05"
scope_note: 2026-10-05
---

# Workflow Designer Experience

> **Graphkit entry journeys 2026-10-13:** choose standalone MCP for agent tools, toolkit plugin/skills for guidance, or playground for authoring; none requires an extension. Own VSIX is the optional all-capabilities bundle. Entry choice must not change profile semantics or require Templates. Existing seven workflow journeys remain completed contracts, not new rebuilding work. Installed-path errors and unmeasured-client limitations stay explicit.


> **Scope note - 2026-10-05.** This document is **accurate but scope-limited**. It predates Designer
> Profile. It remains the authority for the core experience, all seven journeys, the framework-parity
> table (Vue / React / vanilla capability equivalence, behaviour not syntax), the host-callback
> boundary (`onNodeClick`, `onEdgeClick`, `onNodeDoubleClick`, `onNodeResize`, `onNodeDrag` - all
> shipped), persistence and invalid-routing behaviour, and the eight experience guardrails.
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

> **Documentation delivery note - 2026-10-09.** Documentation journeys use text or Markdown through
> the existing MCP knowledge surface or shipped files. They do not introduce a Guidelines browser,
> rebuild a product journey, or require a host probe, capture system, or standalone application to
> establish that the prose is accurate.

## Core experience

A host loads one workflow tree. The designer immediately derives routes, applies any available design snapshot, lays out missing presentation, and emits ready with the designer facade. The user can read the workflow even when no interaction callbacks or persistence adapter are configured.

## Journey 1: Render a parent workflow

1. The host maps its source object to WorkflowDefinition.
2. The renderer resolves workflow and step identities.
3. A routing reader derives edges from the source syntax.
4. The designer applies a matching WorkflowDesign if supplied.
5. Layout fills only presentation that is still missing.
6. The renderer reports diagnostics and readiness.

The host does not construct nodes, edges, ports, groups, revisions, or overlay profiles.

## Journey 2: Enter a sub-workflow

1. The user expands or navigates to a sub-workflow.
2. The designer appends the child id or key to the workflow path.
3. The child uses the same input, routing, design, and callback rules.
4. Its collapse state, geometry, and viewport can be captured in WorkflowDesign.
5. Persistence uses the root-to-child workflow path.

## Journey 3: Inspect or edit a node through the host

1. The host registers node click or another supported callback.
2. The renderer indicates that the action is available.
3. The user triggers it.
4. The callback receives the workflow path and exact readonly source step.
5. The host opens its own drawer, editor, or navigation surface.

When no handler is registered, the designer does not invent an action or open generic business UI.

## Journey 4: Adjust visual design

1. Editing mode enables drag, resize, waypoint, style, or collapse controls.
2. The designer updates internal WorkflowDesign.
3. If registered, design-change and specific interaction callbacks notify the host.
4. getCurrentDesign returns the full current snapshot at any time.
5. Workflow execution data remains unchanged.

## Journey 5: Save locally

1. The renderer or host resolves the current workflow path.
2. The IndexedDB DesignStore saves the current snapshot under the workflow-path key.
3. A later instance loads and applies the snapshot.
4. A malformed, wrong-version, or wrong-path snapshot is rejected without changing current design.
5. A valid snapshot with stale topology applies matching entries and reports the stale identities it ignored.

Local persistence is optional.

## Journey 6: Save on a server or in VS Code

1. The host calls getCurrentDesign or provides a DesignStore adapter.
2. The host applies its own authentication, tenant scope, transport, and conflict policy.
3. The stored WorkflowDesign remains renderer-neutral.
4. On load, the host passes it to applyDesign or returns it through the store port.

The library does not need server concepts to support this journey.

## Journey 7: Handle invalid routing

1. The reader derives every safe route it can.
2. Missing targets, duplicate identities, unsupported shapes, or reader ambiguity produce diagnostics.
3. The canvas renders valid workflow portions and clear diagnostic endpoints.
4. The host may display or log diagnostics through its registered callback.
5. The designer never executes a condition to resolve uncertainty.

## Framework parity

Vue, React, and vanilla must provide the same capabilities using native conventions:

| Capability | Vue | React | Vanilla/VS Code |
|---|---|---|---|
| Input | props | props | constructor/update |
| Node action | emits | callback props | callbacks/events |
| Custom node | slots/components | component registry | renderer registry |
| Facade | component ref and get-designer | ref and onReady | getDesigner |
| Design persistence | store prop or facade | store prop or facade | store option or facade |

Conformance tests validate behavior, not identical surface syntax.

## Experience guardrails

- No action affordance without an available action.
- No mutation of source steps.
- No silent routing guesses.
- No automatic relayout over restored design.
- No dependency on a particular HexaSync parent object.
- No requirement to persist.
- No requirement to expose workflow source data outside the host callback boundary.
- No raw runtime exception for unsupported input/reflection failure; the current valid view and a stable diagnostic remain available.

# Changelog: @beehexa/graphkit

## Unreleased

First release under the graphkit name. The canvas moves from
`@beehexa/hexasync-workflow-vanilla` (last version 2612.14.7) with no change to
what it draws. Names change; see [MIGRATION.md](./MIGRATION.md).

- Classes, CSS variables, the logo role attribute, the drag-and-drop data type
  and the SVG marker ids use the `graphkit` prefix.
- Built-in tones are the Beehexa palette (`blue`, `red`, `green`, `yellow`)
  and the status tones (`success`, `warning`, `danger`, `info`). `crimson`,
  `teal`, `magenta` and `purple` are no longer built in; supply them as host
  tones.
- `@beehexa/graphkit/theme.css` provides the default beehexa.design look.
- `layoutWorkflowStaged` keeps each node level with its layout neighbours in the
  adjacent stages: each stage column of a cluster is reordered by barycentre and
  placed by isotonic regression, keeping the stage x positions and the 56 px
  column gap. A pinned node no longer turns off cluster packing: clusters
  without a pinned node are packed around the clusters with one, which never
  move as a whole: their pinned nodes stay put and their other nodes line up
  around them, never within the 56 px column gap of a pinned node. An empty
  `pinned` set now lays out exactly like no `pinned` option.
- The editor-host bridge and the serializable renderer projection
  (`createVsCodeHostBridge`, `createVanillaRenderer` and their types) are
  removed; they belong to the host.
- A node opacity set through the graph while a trace is active stays after
  `clearTrace()`, also when it equals the trace dimming opacity (0.35).
  Previously the canvas took it for its own dimming and restored the earlier
  opacity.

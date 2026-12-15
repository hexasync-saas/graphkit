# About

Requirements, browser support, migration and licence for `@beehexa/graphkit` and its Vue and React bindings.

## Requirements and browser support

| Requirement | Detail |
| --- | --- |
| Module format | ESM only, compiled to current ECMAScript (`ESNext`). Bundle it for your browser targets |
| Browsers | Current evergreen browsers |
| Container | An element with an explicit height |
| Stylesheet | `@beehexa/graphkit/theme.css`, imported once |
| Content Security Policy | PNG export needs a local `about:blank` frame and inline styles; see [Export to PNG](export.md) |
| Vue binding | Vue 3.5 or later |
| React binding | React and React DOM 18.2 or 19 |

| Optional browser API | Effect |
| --- | --- |
| `ResizeObserver`, Popover API, CSS Typed OM, `currentCSSZoom` | Improve measurement and placement. The canvas has documented fallbacks when they are missing |

| Test coverage | Detail |
| --- | --- |
| Browser tests | Run in Chromium |
| Chromium-only paths | Some export and hit-testing paths are verified in Chromium only; their pages say so |
| Vue Flow parity | Not claimed. Several options accept `'vue-flow'` to opt in to Vue Flow behaviour |

## Migration

Use these steps when you move from `@beehexa/hexasync-workflow-vanilla`, the earlier canvas package.

1. Open `MIGRATION.md`, which ships inside the `@beehexa/graphkit` package.
2. Apply every row: renamed classes, CSS variables, attributes and tones, and every removed export. graphkit ships no alias for an old name.
3. Optional: keep an earlier default with the "To keep the old look" column of the "Default look" table.

**Result:** your app uses graphkit names, and keeps the earlier look wherever you restored an old default.

## Licence

| Item | Detail |
| --- | --- |
| Licence | Source-available; see `LICENSE` in the package |
| Covers | `@beehexa/graphkit`, `@beehexa/graphkit.vue` and `@beehexa/graphkit.react` |
| Website | [www.beehexa.com](https://www.beehexa.com/) |

The built-in icons, in `src/default-icons.ts`, come from two icon sets. Both notices are kept in full in that file and in the built JavaScript.

| Icon set | Icons | Licence | Copyright |
| --- | --- | --- | --- |
| [Lucide](https://lucide.dev) 1.62.0 | All other built-in icons (path data) | ISC | (c) 2026 Lucide Icons and Contributors |
| [Feather](https://feathericons.com) | plus, minus, download, search, minimize-2, lock, chevron-down, chevron-right | MIT | (c) 2013-present Cole Bemis |

# graphkit

**A framework-free DOM and SVG canvas for node-and-edge graphs, with thin Vue and React bindings.** It routes edges around nodes, lays graphs out, supports selection, history, clipboard, find, trace, minimap, whiteboard and PNG export, and draws the beehexa.design look out of the box. A host can override every colour, renderer and CSS variable.

## Packages

| Package | What it is for | Main exports | Docs |
| --- | --- | --- | --- |
| [`@beehexa/graphkit`](packages/graphkit) | The canvas core, usable from any page or framework | `createWorkflowCanvas`, layouts, routing, renderers, `theme.css` | [README](packages/graphkit/README.md), [capability docs](packages/graphkit/docs/README.md) |
| [`@beehexa/graphkit.vue`](packages/graphkit.vue) | Use the canvas in Vue 3 | `GraphkitCanvas`, `useGraphkit`, `createVueRenderer` | [README](packages/graphkit.vue/README.md) |
| [`@beehexa/graphkit.react`](packages/graphkit.react) | Use the canvas in React 18 or 19 | `GraphkitCanvas`, `useGraphkit`, `createReactRenderer` | [README](packages/graphkit.react/README.md) |

```mermaid
flowchart LR
  V["@beehexa/graphkit.vue"] --> C["@beehexa/graphkit"]
  R["@beehexa/graphkit.react"] --> C
  C --> T["@beehexa/design-tokens"]
```

## Quick start

```sh
npm install @beehexa/graphkit
```

```ts
import '@beehexa/graphkit/theme.css';
import { createWorkflowCanvas } from '@beehexa/graphkit';

const canvas = createWorkflowCanvas(document.getElementById('canvas')!, {
  nodes: [
    { id: 'a', label: 'Start', cardLook: { kindLabel: 'Trigger' }, position: { x: 0, y: 0 } },
    { id: 'b', label: 'Finish', cardLook: { kindLabel: 'Action' }, position: { x: 280, y: 0 } },
  ],
  edges: [{ id: 'a-b', source: 'a', target: 'b' }],
});
canvas.fitView();
```

- Every host imports `@beehexa/graphkit/theme.css` once. It loads the Beehexa design tokens; with no other styling option the canvas draws an icon control dock, cards with an icon tile and kind line, brand-blue edges and pill edge labels, in light, dark and high contrast.
- Give the canvas container an explicit height.
- For Vue and React, start from the binding READMEs: [Vue 3](packages/graphkit.vue/README.md#quick-start), [React](packages/graphkit.react/README.md#quick-start).
- Each binding also renders graph nodes with framework components and exposes the graph reactively. The runnable apps under [`examples/`](examples) show both.

## Documentation

| Read | For |
| --- | --- |
| [packages/graphkit/README.md](packages/graphkit/README.md) | Install, quick start, domain model and capability index |
| [packages/graphkit/docs/](packages/graphkit/docs/README.md) | One page per capability: rendering, data, layout, viewport, interaction, export, theming and more |
| [packages/graphkit/MIGRATION.md](packages/graphkit/MIGRATION.md) | Moving from `@beehexa/hexasync-workflow-vanilla` |
| [CHANGELOG.md](CHANGELOG.md) | Release notes |

## Repository layout

| Folder | Content |
| --- | --- |
| `packages/graphkit/` | The core package: `src/`, `styles/theme.css`, `docs/` |
| `packages/graphkit.vue/`, `packages/graphkit.react/` | The framework bindings |
| `examples/` | Runnable consumer apps: `vanilla`, `vue`, `react` (built from the packed packages) and `playground` (one page per canvas capability) |
| `scripts/` | Release and package checks, with their specs in `scripts/__tests__/` |
| `tests/e2e/` | Playwright browser tests over the examples |
| `.github/` | Issue and pull request templates |

## Develop

| Goal | Command |
| --- | --- |
| Set up | `corepack enable` then `yarn install --immutable` |
| Build | `yarn build` |
| Type-check | `yarn typecheck` |
| Unit tests | `yarn test` |
| Browser tests | `yarn test:e2e` (builds the examples from the packed packages and captures light and dark screenshots) |
| Package lint | `yarn lint:package` |
| Packed payload check | `yarn check:payloads` |
| Script specs | `yarn check:scripts` |
| Playground | `yarn workspace @beehexa/graphkit-example-playground dev` |

Requirements: Node.js 22.13 or later and Yarn 4 through Corepack.

## Contribute

- Read [CONTRIBUTING.md](CONTRIBUTING.md) and [AGENTS.md](AGENTS.md) before you open a pull request.
- Keep product, customer and business vocabulary out of the packages; a spec enforces it.
- Add a row to `MIGRATION.md` for every renamed public name.
- Update the capability page under `packages/graphkit/docs/` when behaviour changes.
- Follow the [Code of Conduct](CODE_OF_CONDUCT.md). Report security issues as described in [SECURITY.md](SECURITY.md).

## Licence

graphkit is source-available. See [LICENSE](LICENSE); each package ships the same text. Website: https://www.beehexa.com/

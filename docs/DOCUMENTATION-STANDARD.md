# graphkit documentation standard

This standard defines how the package READMEs and `packages/*/docs/` pages are organised and written. Use it when you add or change a page. `node scripts/check-docs.mjs` checks the measurable rules and fails the build when one breaks.

| Question | Answer |
| --- | --- |
| Who reads the docs | A front-end developer who embeds a graph canvas in their own app |
| What they need | To find the right capability fast, copy working code, and know the exact limits |
| Which standards this follows | See the table below |

| Standard | Used for |
| --- | --- |
| [Diátaxis](https://diataxis.fr) | Page types: tutorial, how-to guide, reference, explanation |
| [Domain-Driven Design](https://martinfowler.com/bliki/BoundedContext.html) | Vocabulary and ownership of each rule |
| [Feature-Sliced Design](https://feature-sliced.design/docs/reference/layers) | Navigation order of the docs index |
| [Google developer documentation style guide](https://developers.google.com/style) | Procedures, code samples and sentence style |

## 1 Page types from Diátaxis

Every page, or every section of a capability page, is exactly one of these four types. Never mix two types in one section.

| Type | Reader's question | Form | Where |
| --- | --- | --- | --- |
| Tutorial | "Teach me from zero" | One numbered path from an empty page to a working result | `docs/tutorial.md` |
| How-to guide | "How do I do X?" | Numbered steps, one action per step, a code block per step, a stated result | `## Guides` section of a capability page |
| Reference | "What exactly does X accept and return?" | Tables of options, methods, events, types and errors | `## Reference` section of a capability page, and `docs/api-reference.md` |
| Explanation | "Why and how does it work?" | A diagram and at most three short paragraphs | `## How it works` section, and `docs/concepts.md` |

## 2 Vocabulary and ownership from DDD

graphkit has six bounded contexts. Each context owns one set of terms and one set of rules. A page uses the terms of its owning context and links to the owner instead of repeating another context's rule.

| Bounded context | Owns | Key terms |
| --- | --- | --- |
| Graph model | The data the host gives and receives | node, edge, group, port, graph snapshot, change |
| Layout | Where nodes are placed | layout algorithm, pinned node, spacing, direction |
| Routing | How edges travel between nodes | route, obstacle, waypoint, jump link |
| Presentation | How nodes, edges and chrome look | card, tone, theme variable, renderer |
| Interaction | What the user does with pointer and keyboard | viewport, selection, drag, connection, shortcut |
| Export | How the scene becomes an image | scene capture, rasterizer, resolver |

`docs/concepts.md` holds the glossary and the context map. A term is defined once there and linked on first use in every other page.

## 3 Navigation from FSD

Feature-Sliced Design orders code in layers, from app-wide setup down to shared building blocks. The docs index uses the same layers so the reader moves from "set it up" to "use one feature" to "look up a detail".

| FSD layer | Docs slice | Pages |
| --- | --- | --- |
| app | Set up the canvas | Large graphs; the tutorial and the Vue and React packages also start here |
| widgets | Ready-made UI | Controls and panels, whiteboard |
| features | One user capability each | Layout, routing, viewport, selection and dragging, connections, editing, resize, find and trace, export |
| entities | The graph model and its look | Graph data, groups, rendering of nodes and edges |
| shared | Cross-cutting building blocks | Theming, custom renderers, accessibility, API reference |

Each feature page is a slice with one public entry point. The page's opening table names that entry point, the same way an FSD slice exposes one public API.

## 4 Capability page template

Every page in the features, entities and widgets slices uses these sections in this order. Leave out a section only when it has no content.

| Order | Section | Content | Type |
| --- | --- | --- | --- |
| 1 | Title and one sentence | Actor, action and outcome, for example "Let users export the graph as a PNG image" | — |
| 2 | At a glance table | Use it when, entry point, bounded context, FSD layer, related pages | — |
| 3 | `## Guides` | One `###` per task, each a numbered procedure | How-to |
| 4 | `## How it works` | One Mermaid diagram, then at most three short paragraphs | Explanation |
| 5 | `## Reference` | Options, methods, events and types as tables | Reference |
| 6 | `## Limits and errors` | Table of condition, result and what to do | Reference |
| 7 | `## Related` | Links to the pages a reader needs next | — |

## 5 How-to guide rules

These rules follow the Google style guide pages on [procedures](https://developers.google.com/style/procedures) and [code samples](https://developers.google.com/style/code-samples).

1. Name the task with an imperative verb: "Download the graph as a PNG", not "PNG download".
2. Start with a one-line **Before you start** that names the prerequisite, usually "You have a canvas from the tutorial", linked to `tutorial.md`.
3. Write the procedure as an ordered list. Each step is one action and starts with a verb.
4. Put the code for a step directly under that step, indented inside the list item.
5. End the guide with a **Result** line that says what the reader sees.

## 6 Code block rules

1. Every fence has a language: `sh`, `ts`, `tsx`, `vue`, `css`, `json`, `text` or `mermaid`.
2. Every `ts`, `tsx`, `vue` and `css` block starts with a file comment that names the file, for example `// main.ts` or `/* styles.css */`. The reader always knows which file the code belongs to.
3. A block shows one idea. Split setup and usage into separate steps.
4. Shown code is complete code a reader can paste. It never contains `declare const`. Guides continue from the tutorial's `canvas` variable, and the step says so.
5. When the same task differs between vanilla TypeScript, Vue and React, show one block per framework under a bold label: **Vanilla TypeScript**, **Vue**, **React**.

## 7 Writing rules

| Rule | Limit | Checked by script |
| --- | --- | --- |
| Paragraph length | At most 3 sentences and 320 characters | ✅ |
| List item length | At most 220 characters | ✅ |
| Table cell length | At most 180 characters | ✅ |
| Fenced code | Has a language; source blocks start with a file comment; no `declare const`; lines at most 80 characters so no block scrolls sideways | ✅ |
| Headings | No trailing colon; no skipped level | ✅ |
| Links | Every relative link and anchor resolves | ✅ |
| Sentences | Short, active, second person ("you") | Review |
| Terms | The owning context's term, linked to the glossary on first use | Review |
| Limits | Each limit is one row in `## Limits and errors`, never a paragraph | Review |

## 8 README rules

The package README is the npm landing page and contains the whole documentation. npm does not render Mermaid and cannot resolve links into a private repository, so the README is generated, never hand-written.

| Rule | How |
| --- | --- |
| One source | The pages in `docs/` are the source. `docs/readme.json` lists the head page, the start pages, the FSD layers with their pages, and the tail page |
| Build | `node scripts/build-readme.mjs packages/<name>/docs/readme.json` writes `README.md` and the docs index `docs/README.md` |
| Order | Head (`overview.md`), Contents, Start here (tutorial, concepts), then one `#` per FSD layer with its pages, then the tail (`about.md`) |
| Headings | A page title becomes `##` under its layer `#`; its sections move down one level, so a guide is `####` and never renders smaller than body text |
| Links | A link to `page.md` or `page.md#anchor` becomes an anchor inside the README; a link outside the docs set fails the build |
| Diagrams | Each Mermaid diagram becomes an equivalent table: a sequence becomes Step, From, To and What happens; a flowchart becomes From, To and Condition or data. When the page already shows that table, put `<!-- readme: omit-diagram -->` directly above the diagram |
| Freshness | `node scripts/build-readme.mjs <manifest> --check` fails when the README is out of date |

## 9 Review before release

1. Run `node scripts/build-readme.mjs packages/graphkit/docs/readme.json`, then `node scripts/check-docs.mjs`. It must print no problems.
2. Render each changed page and read it as a newcomer. Check that every guide can be followed in order without guessing.
3. Check each changed page against its template in section 4.

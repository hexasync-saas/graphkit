# Tutorial: your first canvas

Build a working graph canvas in a plain TypeScript page, from an empty page to two connected cards you can drag.

| Item | Detail |
| --- | --- |
| You need | Node.js and a bundler that handles CSS imports, such as Vite or esbuild |
| You build | A canvas with two cards and one edge, fitted to its container |
| Time | About ten minutes |
| Entry point | `createWorkflowCanvas(host, graph)` returns a `WorkflowCanvas` |
| FSD layer | app |
| Vue or React | Use `@beehexa/graphkit.vue` or `@beehexa/graphkit.react`; see [Packages](overview.md#packages) |

Every guide in these docs continues from the three variables you create here: `host`, `graph` and `canvas`.

## Build the canvas

1. Install the package.

   ```sh
   npm install @beehexa/graphkit
   ```

2. Add the imports at the top of `main.ts`. The theme CSS loads the design tokens that the default look reads; import it once.

   ```ts
   // main.ts
   import '@beehexa/graphkit/theme.css';
   import { createWorkflowCanvas } from '@beehexa/graphkit';
   import type { WorkflowCanvasGraph } from '@beehexa/graphkit';
   ```

3. Add a container with a height. The canvas fills its container, so a container without a height shows nothing.

   ```ts
   // main.ts
   const host = document.createElement('div');
   host.style.height = '480px';
   document.body.append(host);
   ```

4. Write the graph data: a list of [nodes](concepts.md#glossary) and a list of edges. Every ID must be unique.

   ```ts
   // main.ts
   const graph: WorkflowCanvasGraph = {
     nodes: [
       {
         id: 'start',
         label: 'Start',
         position: { x: 0, y: 0 },
         cardLook: { kindLabel: 'Trigger' },
       },
       {
         id: 'finish',
         label: 'Finish',
         position: { x: 320, y: 0 },
         cardLook: { kindLabel: 'Action' },
       },
     ],
     edges: [{ id: 'next', source: 'start', target: 'finish', label: 'then' }],
   };
   ```

5. Create the canvas in the container.

   ```ts
   // main.ts
   const canvas = createWorkflowCanvas(host, graph);
   ```

6. Fit the graph into the visible area.

   ```ts
   // main.ts
   canvas.fitView();
   ```

7. Listen to `change`. The listener receives a copy of the graph after each committed change.

   ```ts
   // main.ts
   const stopListening = canvas.on('change', (next) => {
     console.log(`The graph has ${next.nodes.length} nodes.`);
   });
   ```

8. Destroy the canvas when your page unmounts. This removes the canvas element from `host` and releases its observers.

   ```ts
   // main.ts
   export function unmount(): void {
     stopListening();
     canvas.destroy();
   }
   ```

**Result:** the page shows two cards, Start and Finish, joined by an edge labelled "then", with the control dock in the corner. When you drag a card, the console logs the node count.

## If the canvas stays empty

| Condition | Result | What to do |
| --- | --- | --- |
| The container has no height | The canvas has no area; `fitView()` returns `false` | Give `host` an explicit height |
| The container is hidden when you call `fitView()` | `fitView()` returns `false` and the view does not move | Call `fitView()` again once the container is visible |
| `theme.css` is not imported | The default look has no colours | Import `@beehexa/graphkit/theme.css` once |
| Two nodes or two edges share an ID, or an ID is empty | `createWorkflowCanvas` throws | Make every ID unique and non-empty |
| You call a method after `destroy()` | Throws `Workflow canvas has been destroyed.` | Create a new canvas |

## Next steps

| Goal | Page |
| --- | --- |
| Learn the terms and how the parts fit together | [Concepts](concepts.md) |
| Load, replace, save or control the graph | [Graph data](graph-data.md) |
| Place nodes automatically | [Layout](layout.md) |
| Pan, zoom and follow long edges | [Viewport and navigation](viewport.md) |
| Let users select, drag and delete | [Selection, dragging and deletion](interaction.md) |
| Let users draw edges | [Connections and handles](connections.md) |
| Change colours and tones | [Theming](theming.md) |
| Save the graph as a PNG | [Export to PNG](export.md) |
| Look up an option, method or event | [API reference](api-reference.md) |

import { defineComponent, h, onBeforeUnmount, onMounted, shallowRef, watch, type PropType } from 'vue';
import { createWorkflowCanvas, type WorkflowCanvas, type WorkflowCanvasGraph, type WorkflowCanvasOptions } from '@beehexa/graphkit';

/**
 * Mounts a graphkit canvas into its own `<div>` and releases it on unmount.
 *
 * - `graph` is the initial graph; a new `graph` object later is applied with `canvas.setGraph`, which keeps the
 *   viewport. Changes the user makes on the canvas do not need to flow back through the prop.
 * - `options` are read once, when the canvas is created. Change them later through the canvas handle's setters, or
 *   give the component a new `key` to create a new canvas.
 * - The handle is exposed as `canvas` on the template ref and passed to the `ready` event.
 *
 * Give the component (or its parent) an explicit height; `class` and `style` fall through to the `<div>`. Type a
 * template ref as `GraphkitCanvasInstance` to read `canvas`.
 */
export const GraphkitCanvas = defineComponent({
  name: 'GraphkitCanvas',
  props: {
    graph: { type: Object as PropType<WorkflowCanvasGraph>, required: true },
    options: { type: Object as PropType<WorkflowCanvasOptions>, default: undefined },
  },
  emits: {
    ready: (canvas: WorkflowCanvas) => typeof canvas === 'object' && canvas !== null,
  },
  setup(props, { emit, expose }) {
    const element = shallowRef<HTMLDivElement>();
    const canvas = shallowRef<WorkflowCanvas>();
    let applied: WorkflowCanvasGraph | undefined;
    onMounted(() => {
      const created = createWorkflowCanvas(element.value!, props.graph, props.options);
      applied = props.graph; canvas.value = created;
      emit('ready', created);
    });
    watch(() => props.graph, (graph) => {
      if (!canvas.value || graph === applied) return;
      applied = graph; canvas.value.setGraph(graph);
    });
    onBeforeUnmount(() => {
      const owned = canvas.value; canvas.value = undefined;
      owned?.destroy();
    });
    expose({ canvas });
    return () => h('div', { ref: element });
  },
});

/** A `GraphkitCanvas` template ref: `canvas` is the handle while it is mounted, otherwise `undefined`. */
export type GraphkitCanvasInstance = InstanceType<typeof GraphkitCanvas> & { readonly canvas: WorkflowCanvas | undefined };

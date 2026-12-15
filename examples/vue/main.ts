import '@beehexa/graphkit/theme.css';
import { createApp, defineComponent, h, ref, type PropType } from 'vue';
import { createWorkflowRendererRegistry, type WorkflowCanvasGraph, type WorkflowCanvasRendererContext } from '@beehexa/graphkit';
import { createVueRenderer, GraphkitCanvas, useGraphkit, type GraphkitCanvasInstance } from '@beehexa/graphkit.vue';

// A small order-handling graph: one branch and a merge, so the canvas routes edges around nodes. The last step is
// drawn by a Vue component; the others use the canvas's own node card. No styling option is passed: the icon dock,
// the cards, the blue edges and the label pills are graphkit's default look (beehexa.design).
const graph: WorkflowCanvasGraph = {
  nodes: [
    { id: 'receive', label: 'Receive order', cardLook: { kindLabel: 'Trigger' }, position: { x: 0, y: 120 } },
    { id: 'check', label: 'Check stock', cardLook: { kindLabel: 'Decision' }, position: { x: 280, y: 120 } },
    { id: 'reserve', label: 'Reserve items', cardLook: { kindLabel: 'Action' }, position: { x: 560, y: 0 } },
    { id: 'backorder', label: 'Create backorder', cardLook: { kindLabel: 'Action' }, position: { x: 560, y: 240 } },
    { id: 'notify', label: 'Notify customer', type: 'vue-card', position: { x: 840, y: 120 } },
  ],
  edges: [
    { id: 'receive-check', source: 'receive', target: 'check' },
    { id: 'check-reserve', source: 'check', target: 'reserve', label: 'in stock' },
    { id: 'check-backorder', source: 'check', target: 'backorder', label: 'missing' },
    { id: 'reserve-notify', source: 'reserve', target: 'notify' },
    { id: 'backorder-notify', source: 'backorder', target: 'notify' },
  ],
};

const VueCard = defineComponent({
  props: { context: { type: Object as PropType<WorkflowCanvasRendererContext>, required: true } },
  setup: props => () => h('div', { 'data-example-card': 'vue', style: { display: 'grid', gap: 'var(--bh-space-050)' } }, [
    h('span', { style: { font: 'var(--bh-font-heading-xsmall)' } }, (props.context.state as { label?: string }).label),
    h('small', { style: { font: 'var(--bh-font-body-small)', color: 'var(--bh-diagram-node-desc)' } }, 'drawn by Vue'),
  ]),
});
const renderers = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(failure => console.error(failure.error));
renderers.register('node', 'vue-card', createVueRenderer(VueCard));

createApp(defineComponent({
  setup() {
    const view = ref<GraphkitCanvasInstance>();
    const { graph: current } = useGraphkit(() => view.value?.canvas);
    return () => [
      h(GraphkitCanvas, {
        ref: view, id: 'graph', 'aria-label': 'Example graph', graph, options: { jumps: false, renderers },
        onReady: canvas => { canvas.fitView(); Object.assign(window, { graphkitCanvas: canvas }); },
      }),
      h('p', { id: 'status' }, current.value ? `${current.value.nodes.length} nodes, ${current.value.edges.length} edges` : 'Loading'),
    ];
  },
})).mount('#app');

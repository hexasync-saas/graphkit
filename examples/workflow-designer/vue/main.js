import { createApp, h } from 'vue';
import { VueWorkflowRenderer } from '@beehexa/workflow-designer-vue';
import '@vue-flow/core/dist/style.css';
import { workflow, scene, designer, handlers } from '../shared/configuration.js';
const app = createApp({ render: () => h(VueWorkflowRenderer, { workflow, scene, designer, handlers }) });
app.mount('#app');
window.addEventListener('pagehide', () => { app.unmount(); designer.dispose(); }, { once: true });

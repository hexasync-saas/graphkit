import { createVanillaWorkflowRenderer } from '@beehexa/workflow-designer-vanilla';
import { workflow, scene, designer, handlers } from '../shared/configuration.js';
const renderer = createVanillaWorkflowRenderer({ container: document.getElementById('app'), workflow, scene, designer, handlers });
window.addEventListener('pagehide', () => { renderer.dispose(); designer.dispose(); }, { once: true });

import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { ReactWorkflowRenderer } from '@beehexa/workflow-designer-react';
import '@xyflow/react/dist/style.css';
import { workflow, scene, designer, handlers } from '../shared/configuration.js';
const root = createRoot(document.getElementById('app'));
root.render(createElement(ReactWorkflowRenderer, { workflow, scene, designer, handlers }));
window.addEventListener('pagehide', () => { root.unmount(); designer.dispose(); }, { once: true });

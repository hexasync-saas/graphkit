import { createWorkflowResponsivePanelSurface } from '../src/responsive-panel-surface.js';
const root = document.createElement('div'); root.style.setProperty('--bh-breakpoint-lg', '1024px'); root.style.setProperty('--bh-breakpoint-xl', '1440px');
let dismissals = 0; const surface = createWorkflowResponsivePanelSurface(root, { onDismiss: () => { dismissals++; } });
document.body.append(surface.wrapper); if (new URLSearchParams(location.search).has('fallback')) Object.defineProperty(surface.panelHost, 'showModal', { value: undefined });
const input = document.createElement('input'); const button = document.createElement('button'); button.textContent = 'Button'; const shadowHost = document.createElement('div'); shadowHost.dataset.workflowNoKeys = ''; const shadowInput = document.createElement('input'); shadowHost.attachShadow({ mode: 'closed' }).append(shadowInput); surface.panelHost.append(input, button, shadowHost); surface.setOpen(true);
Object.assign(window, { surface, input, button, shadowInput, getDismissals: () => dismissals });

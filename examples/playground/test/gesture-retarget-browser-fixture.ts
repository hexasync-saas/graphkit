import '@beehexa/design-tokens/css';
import { createWorkflowCanvas } from '@beehexa/graphkit';
const canvas = createWorkflowCanvas(document.querySelector<HTMLElement>('#canvas')!, { nodes: [{ id: 'a', label: 'A', position: { x: 30, y: 30 }, width: 160, height: 80, selected: true, resizable: true }, { id: 'g', label: 'Group', position: { x: 350, y: 30 }, width: 160, height: 80, group: { expanded: false } }], edges: [] });
let toggles = 0; canvas.on('groupToggle', () => { toggles++; Object.assign(window, { groupToggles: toggles }); });
Object.assign(window, { gestureRetargetCanvas: canvas, groupToggles: 0 });

import '@beehexa/design-tokens/css';
import { createWorkflowFind } from '../../../packages/graphkit/src/index.js';
const host = document.querySelector<HTMLElement>('#canvas')!;
const picked: string[] = []; const hostKeys: string[] = [];
host.addEventListener('keydown', event => hostKeys.push(`${event.key}:${event.ctrlKey}:${event.defaultPrevented}:${event.isTrusted}`));
const find = createWorkflowFind(host, { nodes: [{id:'a'}, {id:'b'}], onPick: node => {picked.push(node.id);} });
find.setOpen(true); Object.assign(window, { findModifiersProbe: {find, picked, hostKeys} });

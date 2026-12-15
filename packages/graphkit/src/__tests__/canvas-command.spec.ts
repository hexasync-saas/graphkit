// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { createWorkflowCanvas, type WorkflowCanvasCommand } from '../canvas.js'

afterEach(() => { document.body.replaceChildren() })
const graph = () => ({ nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 50 }], edges: [] })
const press = (target: Element, key: string) => { const event = new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true }); target.dispatchEvent(event); return event }

it.each(['open', 'closed'] as const)('emits focused-node open in a %s shadow root even with controlled selection', mode => {
  const shell = document.createElement('div'); document.body.append(shell); const shadow = shell.attachShadow({ mode }); const host = document.createElement('div'); shadow.append(host)
  const canvas = createWorkflowCanvas(host, graph(), { controlled: { nodes: true } }); const commands: WorkflowCanvasCommand[] = []; const off = canvas.on('command', command => commands.push(command))
  const node = host.querySelector<HTMLElement>('[data-node-id="a"]')!; node.focus(); expect(press(node, 'Enter').defaultPrevented).toBe(true); expect(commands).toEqual([{ action: 'open', nodeId: 'a' }]); expect(canvas.getSnapshot().nodes[0]?.selected).not.toBe(true)
  off(); press(node, 'Enter'); expect(commands).toHaveLength(1); canvas.destroy()
})

it('honors shortcut interception and publishes find, help and legend once', () => {
  const host = document.createElement('div'); document.body.append(host); const intercept = vi.fn((action: string) => action === 'find'); const canvas = createWorkflowCanvas(host, graph(), { onShortcut: intercept }); const commands: WorkflowCanvasCommand[] = []; canvas.on('command', command => commands.push(command))
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; root.focus(); press(root, '/'); press(root, '?'); canvas.setHelpOpen(false); root.focus(); press(root, 'l'); expect(commands).toEqual([{ action: 'help' }, { action: 'legend' }]); canvas.destroy()
})

it('stops default open behavior if a command listener destroys the canvas', () => {
  const host = document.createElement('div'); document.body.append(host); const canvas = createWorkflowCanvas(host, graph()); const listener = vi.fn(() => canvas.destroy()); canvas.on('command', listener)
  const node = host.querySelector<HTMLElement>('[data-node-id="a"]')!; node.focus(); expect(() => press(node, 'Enter')).not.toThrow(); expect(listener).toHaveBeenCalledOnce(); expect(host.querySelector('.graphkit-canvas')).toBeNull()
})

it('opens the built-in panel after the command in uncontrolled mode', () => {
  const host = document.createElement('div'); document.body.append(host); const events: string[] = []
  const canvas = createWorkflowCanvas(host, graph(), { panel: { mount(container) { events.push('panel'); container.textContent = 'Node details'; return { update() {}, destroy() {} } } } }); canvas.on('command', command => events.push(command.action))
  const node = host.querySelector<HTMLElement>('[data-node-id="a"]')!; node.focus(); press(node, 'Enter'); expect(events).toEqual(['open', 'panel']); expect(host.textContent).toContain('Node details'); canvas.destroy()
})

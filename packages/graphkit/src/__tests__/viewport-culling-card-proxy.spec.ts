// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'
import { createWorkflowCulledCardProxy } from '../viewport-culling-card-proxy.js'

it('retains built-in card semantics and image names without cloning image resources', () => {
  const node = document.createElement('div'); node.innerHTML = '<div data-builtin-node-card><div data-workflow-node-card role="group" aria-label="Step. Connector"><span>Step</span><img src="/logo.png" alt="Connector"><span hidden>Fallback</span></div></div>'
  const result = createWorkflowCulledCardProxy(node, () => {})!
  expect(result.getAttribute('role')).toBe('group'); expect(result.getAttribute('aria-label')).toBe('Step. Connector')
  expect(result.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('Connector'); expect(result.querySelector('img')).toBeNull()
  expect(result.querySelector('[hidden]')?.textContent).toBe('Fallback')
})

it('remounts through the host for a focused semantic child and refuses unsupported content', () => {
  const node = document.createElement('div'); node.innerHTML = '<div data-builtin-node-card><div data-workflow-node-card><span tabindex="0">Details</span></div></div>'
  const focus = vi.fn(); const result = createWorkflowCulledCardProxy(node, focus)!; document.body.append(result)
  result.querySelector<HTMLElement>('[tabindex]')!.focus(); expect(focus).toHaveBeenCalledWith(node.querySelector('[tabindex]'))
  node.querySelector('[data-workflow-node-card]')!.append(document.createElement('button')); expect(createWorkflowCulledCardProxy(node, focus)).toBeNull(); result.remove()
})

it('preserves hidden detail and explicitly visible descendants in the accessible proxy', () => {
  const node = document.createElement('div'); node.innerHTML = '<div data-builtin-node-card><div data-workflow-node-card role="group"><div style="visibility:hidden"><span>Hidden detail</span><span style="visibility:visible">Visible exception</span></div><span style="display:none">Not displayed</span></div></div>'; document.body.append(node)
  const result = createWorkflowCulledCardProxy(node, () => {})!
  const hidden = result.querySelector('div')!; expect(hidden.style.visibility).toBe('hidden')
  expect(hidden.querySelectorAll('span')[1]!.style.visibility).toBe('visible'); expect(result.querySelector('[hidden]')?.textContent).toBe('Not displayed'); node.remove()
})

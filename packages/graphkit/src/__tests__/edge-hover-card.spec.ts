// @vitest-environment jsdom
// `attachWorkflowEdgeHoverCard`, moved from the extension's profile canvas look (`attachEdgeHoverCard`). The extension
// checks it only in a browser runner, so these cases pin the behaviour of its source.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { attachWorkflowEdgeHoverCard } from '../edge-hover-card.js';

afterEach(() => { document.body.replaceChildren(); });

const setup = (className?: string) => {
  const viewport = document.createElement('div'); document.body.append(viewport);
  viewport.getBoundingClientRect = () => ({ left: 10, top: 20, width: 500, height: 300, right: 510, bottom: 320, x: 10, y: 20, toJSON() {} });
  viewport.innerHTML = '<svg><path data-edge-hit="gate"></path><path data-edge-id="flow"></path><path data-edge-hit="quiet"></path></svg><div data-node-id="n">card</div>';
  const contentOf = vi.fn((id: string) => id === 'gate' ? { title: 'Depends', category: 'Dependency', detail: 'Orders to Stock' } : id === 'flow' ? { title: 'Writes', detail: 'Stock to Shelf' } : undefined);
  const detach = attachWorkflowEdgeHoverCard(viewport, contentOf, className ? { className } : undefined);
  const card = viewport.querySelector<HTMLElement>(`.${className ?? 'graphkit-edge-hover-card'}`)!;
  const move = (selector: string, clientX = 100, clientY = 100) => viewport.querySelector(selector)!.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX, clientY }));
  return { viewport, contentOf, detach, card, move };
};

describe('edge hover card', () => {
  it('starts hidden and decorative', () => {
    const { card } = setup();
    expect(card.hidden).toBe(true); expect(card.getAttribute('aria-hidden')).toBe('true');
  });

  it('shows the content of the edge under the pointer, by hit area or by path, next to the pointer', () => {
    const { card, move } = setup();
    move('[data-edge-hit="gate"]', 100, 100);
    expect(card.hidden).toBe(false);
    expect([card.querySelector('strong')!.textContent, card.querySelector('span')!.textContent]).toEqual(['Depends (Dependency)', 'Orders to Stock']);
    expect([card.style.left, card.style.top]).toEqual(['104px', '94px']);
    move('[data-edge-id="flow"]', 600, 400);
    expect([card.querySelector('strong')!.textContent, card.querySelector('span')!.textContent]).toEqual(['Writes', 'Stock to Shelf']);
    // Kept inside the viewport: at most its width (height) less the card's size and 8 px.
    expect([card.style.left, card.style.top]).toEqual(['492px', '292px']);
  });

  it('hides over anything without content, and on leave or press', () => {
    const { viewport, card, move } = setup();
    move('[data-edge-hit="gate"]'); move('[data-node-id]'); expect(card.hidden).toBe(true);
    move('[data-edge-hit="gate"]'); move('[data-edge-hit="quiet"]'); expect(card.hidden).toBe(true);
    move('[data-edge-hit="gate"]'); viewport.dispatchEvent(new MouseEvent('pointerleave')); expect(card.hidden).toBe(true);
    move('[data-edge-hit="gate"]'); viewport.dispatchEvent(new MouseEvent('pointerdown')); expect(card.hidden).toBe(true);
  });

  it('asks for content once per move and rewrites the text only when the edge changes', () => {
    const { card, contentOf, move } = setup();
    move('[data-edge-hit="gate"]'); const title = card.querySelector('strong')!.firstChild;
    move('[data-edge-hit="gate"]', 120, 130);
    expect(contentOf).toHaveBeenCalledTimes(2);
    expect(card.querySelector('strong')!.firstChild).toBe(title);
  });

  it('takes a host class, and removes the card and its listeners on detach', () => {
    const { viewport, card, contentOf, detach, move } = setup('host-card');
    expect(card.className).toBe('host-card');
    detach();
    expect(card.isConnected).toBe(false);
    move('[data-edge-hit="gate"]');
    expect(contentOf).not.toHaveBeenCalled();
    expect(viewport.querySelector('.host-card')).toBeNull();
  });
});

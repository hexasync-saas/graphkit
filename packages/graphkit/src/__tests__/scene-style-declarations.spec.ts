// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { setWorkflowStyleDeclarations, type WorkflowStyleDeclaration } from '../scene-style-declarations.js';

// The batched write must leave the same declarations as one setProperty call per entry.
function compare(initial: string, entries: WorkflowStyleDeclaration[]) {
  const sequential = document.createElement('span').style; sequential.cssText = initial;
  for (const [name, value, priority] of entries) sequential.setProperty(name, value, priority);
  const batched = document.createElement('span').style; batched.cssText = initial;
  setWorkflowStyleDeclarations(batched, entries);
  expect(batched.cssText).toBe(sequential.cssText);
  for (const name of Array.from(sequential)) {
    expect(batched.getPropertyValue(name), name).toBe(sequential.getPropertyValue(name));
    expect(batched.getPropertyPriority(name), name).toBe(sequential.getPropertyPriority(name));
  }
  return batched;
}

describe('setWorkflowStyleDeclarations', () => {
  it('replaces existing declarations in place and appends new ones', () => {
    const style = compare('color: red; width: 10px', [['width', '20px', ''], ['height', '5px', 'important'], ['color', 'blue', '']]);
    expect(style.getPropertyValue('height')).toBe('5px'); expect(style.getPropertyPriority('height')).toBe('important');
  });
  it('lets a normal entry replace an important declaration and the last entry win', () => {
    compare('color: red !important', [['color', 'green', ''], ['top', '1px', ''], ['top', '2px', 'important']]);
  });
  it('removes a property for an empty value', () => {
    expect(compare('color: red; width: 10px', [['color', '', '']]).getPropertyValue('color')).toBe('');
  });
  it('keeps the previous declaration when the new value is invalid', () => {
    expect(compare('width: 10px', [['width', 'not a length', ''], ['height', 'not a length', '']]).getPropertyValue('width')).toBe('10px');
  });
  it('writes sequentially when a kept shorthand with var() leaves its longhands without a value', () => {
    compare('margin: var(--gap)', [['color', 'red', '']]);
  });
  it('replaces every longhand of a shorthand with var() in one write', () => {
    const style = compare('color: blue; margin: var(--gap)', [['margin-top', '1px', ''], ['margin-right', '2px', ''], ['margin-bottom', '3px', ''], ['margin-left', '4px', ''], ['color', 'red', '']]);
    expect(style.getPropertyValue('margin')).toBe('1px 2px 3px 4px');
  });
  it('does nothing without entries', () => {
    const style = document.createElement('span').style; style.cssText = 'color: red';
    setWorkflowStyleDeclarations(style, []); expect(style.cssText).toBe('color: red;');
  });
});

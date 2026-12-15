import { describe, expect, it } from 'vitest';
import { workflowAutoPanVelocity } from '../auto-pan-velocity.js';

describe('Vue Flow auto-pan velocity', () => {
  it.each([[0,15],[1,14.625],[20,7.5],[39,.375],[40,0],[160,0],[161,-.375],[180,-7.5],[200,-15],[220,-15]])('maps x=%s to %s in a 200px pane', (x, expected) => {
    expect(workflowAutoPanVelocity(x,200,15)).toBe(expected);
  });
  it('preserves source left-edge precedence for narrow panes and applies zero speed', () => {
    expect(workflowAutoPanVelocity(20,60,15)).toBe(7.5);
    expect(workflowAutoPanVelocity(40,60,15)).toBe(-7.5);
    expect(workflowAutoPanVelocity(0,200,0)).toBe(0);
  });
});

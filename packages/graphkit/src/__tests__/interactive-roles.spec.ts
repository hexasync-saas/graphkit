// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { hasWorkflowInteractiveRole } from '../interactive-roles.js';
it.each([['bogus radio',true],['widget radio',true],['none radio',false],['presentation radio',false],['heading radio',false],['radio checkbox',true],['bogus\t\nradio',true],['button radio',true],['BOGUS radio',true],['RADIO',true],['NONE radio',false],['progressbar radio',false],['region radio',false],['toolbar radio',false],['searchbox',true],['option',true],['gridcell',true],['treeitem',true],['scrollbar',true],['',false]])('applies first known concrete role to %s', (role, expected) => {
 const element=document.createElement('div');element.setAttribute('role',role);expect(hasWorkflowInteractiveRole(element)).toBe(expected);
});
it('reads a changed role immediately',()=>{const element=document.createElement('div');element.setAttribute('role','none radio');expect(hasWorkflowInteractiveRole(element)).toBe(false);element.setAttribute('role','bogus radio');expect(hasWorkflowInteractiveRole(element)).toBe(true);});
it.each([['0',true],['-1',true],[' +2suffix',true],['foo',false],['',false]])('recognizes a separator with tabindex %j as interactive: %s', (tabindex, expected) => {
 const element=document.createElement('div');element.setAttribute('role','unknown separator');element.setAttribute('tabindex',tabindex);expect(hasWorkflowInteractiveRole(element)).toBe(expected);
 element.setAttribute('role','none separator');expect(hasWorkflowInteractiveRole(element)).toBe(false);
});
it('leaves an unfocusable decorative separator as canvas content',()=>{const element=document.createElement('div');element.setAttribute('role','separator');expect(hasWorkflowInteractiveRole(element)).toBe(false);});

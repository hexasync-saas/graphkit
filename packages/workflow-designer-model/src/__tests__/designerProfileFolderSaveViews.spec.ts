import { describe, expect, test } from 'vitest';
import {
  DESIGNER_DIAGNOSTIC_CATALOG,
  DESIGNER_PROFILE_FOLDER_SAVE_CONFLICT_VIEW_SHAPES,
  DESIGNER_PROFILE_FOLDER_SAVE_VIEW_SHAPES,
} from '../index.js';

const STATUSES = new Set([
  'dirty', 'externally-changed', 'conflict', 'staging', 'recovery', 'saved',
]);
const ACTIONS = new Set(['reload', 'recover', 'discard', 'overwrite']);

describe('published profile-folder save view shapes', () => {
  test('every shape is well formed, uniquely identified and distinct', () => {
    const ids = new Set<string>();
    const signatures = new Set<string>();
    for (const shape of DESIGNER_PROFILE_FOLDER_SAVE_VIEW_SHAPES) {
      expect(ids.has(shape.id), `duplicate shape id: ${shape.id}`).toBe(false);
      ids.add(shape.id);
      expect(STATUSES.has(shape.status), `unknown status: ${shape.status}`).toBe(true);
      for (const action of shape.actions) {
        expect(ACTIONS.has(action), `unknown action: ${action}`).toBe(true);
      }
      expect(shape.meaning.length, shape.id).toBeGreaterThan(20);
      expect(shape.nextStep.length, shape.id).toBeGreaterThan(10);
      expect(['save-session', 'permission-wrapper']).toContain(shape.origin);

      const signature = JSON.stringify([
        shape.status, shape.diagnosticCode, shape.actions, shape.carriesConfirmation, shape.origin,
      ]);
      expect(signatures.has(signature), `duplicate shape signature: ${shape.id}`).toBe(false);
      signatures.add(signature);
    }
  });

  test('every diagnostic a shape names is a catalogued diagnostic', () => {
    const catalogued = new Set<string>(DESIGNER_DIAGNOSTIC_CATALOG.map(entry => entry.code));
    for (const shape of DESIGNER_PROFILE_FOLDER_SAVE_VIEW_SHAPES) {
      if (shape.diagnosticCode === null) continue;
      expect(catalogued.has(shape.diagnosticCode), shape.diagnosticCode).toBe(true);
    }
  });

  test('only a conflict view carries an overwrite confirmation', () => {
    for (const shape of DESIGNER_PROFILE_FOLDER_SAVE_VIEW_SHAPES) {
      if (!shape.carriesConfirmation) continue;
      expect(shape.status, shape.id).toBe('conflict');
      expect(shape.actions, shape.id).toContain('overwrite');
    }
    for (const shape of DESIGNER_PROFILE_FOLDER_SAVE_VIEW_SHAPES) {
      if (!shape.actions.includes('overwrite')) continue;
      expect(shape.carriesConfirmation, shape.id).toBe(true);
    }
  });

  test('the conflict projection is the diagnostic-bearing save-session views only', () => {
    expect(DESIGNER_PROFILE_FOLDER_SAVE_CONFLICT_VIEW_SHAPES).toEqual(
      DESIGNER_PROFILE_FOLDER_SAVE_VIEW_SHAPES.filter(
        shape => shape.origin === 'save-session' && shape.diagnosticCode !== null,
      ),
    );
    // The enumeration Story 4.4's conflict investigation measured. A seventeenth shape is a real
    // product change and must be published, so it moves this number deliberately.
    expect(DESIGNER_PROFILE_FOLDER_SAVE_CONFLICT_VIEW_SHAPES).toHaveLength(16);
  });
});

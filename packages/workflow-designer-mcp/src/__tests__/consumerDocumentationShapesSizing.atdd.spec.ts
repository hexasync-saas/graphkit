import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import {
  DESIGNER_PROFILE_LIMITS,
  DesignerProfileValidationError,
  validateDesignerShapeDeclarations,
} from '@beehexa/workflow-designer-profile';
import {
  constrainWorkflowRendererShapeSize,
  resolveDesignerShape,
} from '@beehexa/workflow-designer-core';
import {
  consumerDocumentationBundle,
} from '@beehexa/workflow-designer-docs';
import { describe, expect, test } from 'vitest';
import { createWorkflowDesignerMcpServer } from '../server.js';


const document = consumerDocumentationBundle.find(entry => entry.id === 'designer-profile-contract');
if (!document) throw new Error('The designer-profile-contract document is missing.');

const section = document.content.split('\n## Shapes and sizing\n')[1]?.split('\n## ')[0] ?? '';

const captureShapeDiagnostic = (declarations: unknown): string => {
  let thrown: unknown;
  try {
    validateDesignerShapeDeclarations(declarations);
  } catch (error) {
    thrown = error;
  }
  expect(thrown).toBeInstanceOf(DesignerProfileValidationError);
  return (thrown as DesignerProfileValidationError).code;
};

const textContent = (contents: readonly unknown[]): string => {
  const first = contents[0];
  return typeof first === 'object' && first !== null && 'text' in first && typeof first.text === 'string'
    ? first.text
    : '';
};

describe('Story 6.12 shapes and sizing documentation (ATDD)', () => {
  ;

  ;

  test('[P1] maps invalid declarations to the diagnostics stated in the chapter', () => {
    const fixed = { geometry: 'rectangle', sizing: { mode: 'fixed', width: 100, height: 50 } };
    const cases = [
      {
        name: 'missing required field',
        declaration: { geometry: 'rectangle' },
        code: 'DESIGNER_PROFILE_MISSING_FIELD',
        documented: 'a missing required member reports `DESIGNER_PROFILE_MISSING_FIELD`',
      },
      {
        name: 'unknown field',
        declaration: { ...fixed, unexpected: true },
        code: 'DESIGNER_PROFILE_UNKNOWN_FIELD',
        documented: 'an unknown member reports `DESIGNER_PROFILE_UNKNOWN_FIELD`',
      },
      {
        name: 'unsupported geometry',
        declaration: { ...fixed, geometry: 'star' },
        code: 'DESIGNER_PROFILE_SHAPE_GEOMETRY_UNSUPPORTED',
        documented: 'Unsupported geometry reports `DESIGNER_PROFILE_SHAPE_GEOMETRY_UNSUPPORTED`',
      },
      {
        name: 'dimension outside public range',
        declaration: { geometry: 'rectangle', sizing: { mode: 'fixed', width: 0, height: 50 } },
        code: 'DESIGNER_PROFILE_INVALID_INPUT',
        documented: 'invalid sizing modes or dimensions',
      },
      {
        name: 'invalid sizing mode',
        declaration: { geometry: 'rectangle', sizing: { mode: 'automatic', width: 100, height: 50 } },
        code: 'DESIGNER_PROFILE_INVALID_INPUT',
        documented: 'invalid sizing modes or dimensions',
      },
      {
        name: 'initial outside bounds',
        declaration: { geometry: 'rectangle', sizing: { mode: 'resizable', initialWidth: 40, initialHeight: 50, minWidth: 60 } },
        code: 'DESIGNER_PROFILE_INVALID_INPUT',
        documented: 'out-of-bound initials',
      },
      {
        name: 'unequal fixed square axes',
        declaration: { geometry: 'square', sizing: { mode: 'fixed', width: 100, height: 50 } },
        code: 'DESIGNER_PROFILE_INVALID_INPUT',
        documented: 'unequal square/circle axes',
      },
      {
        name: 'unequal resizable circle initials',
        declaration: { geometry: 'circle', sizing: { mode: 'resizable', initialWidth: 100, initialHeight: 50 } },
        code: 'DESIGNER_PROFILE_INVALID_INPUT',
        documented: 'unequal square/circle axes',
      },
      {
        name: 'unpaired equal-axis minimum',
        declaration: { geometry: 'square', sizing: { mode: 'resizable', initialWidth: 100, initialHeight: 100, minWidth: 50 } },
        code: 'DESIGNER_PROFILE_INVALID_INPUT',
        documented: 'optional minimum or maximum bound must be supplied as a width/height pair with equal values',
      },
      {
        name: 'blank content key',
        declaration: { ...fixed, contentKey: '  ' },
        code: 'DESIGNER_PROFILE_INVALID_INPUT',
        documented: 'blank or invalid-Unicode `contentKey` values report `DESIGNER_PROFILE_INVALID_INPUT`',
      },
      {
        name: 'invalid-Unicode content key',
        declaration: { ...fixed, contentKey: '\ud800' },
        code: 'DESIGNER_PROFILE_INVALID_INPUT',
        documented: 'blank or invalid-Unicode `contentKey` values report `DESIGNER_PROFILE_INVALID_INPUT`',
      },
      {
        name: 'contradictory bounds',
        declaration: { geometry: 'rectangle', sizing: { mode: 'resizable', initialWidth: 80, initialHeight: 50, minWidth: 90, maxWidth: 70 } },
        code: 'DESIGNER_PROFILE_SHAPE_BOUNDS_CONTRADICTORY',
        documented: 'contradictory minimum/maximum bounds report `DESIGNER_PROFILE_SHAPE_BOUNDS_CONTRADICTORY`',
      },
      {
        name: 'overlong content key',
        declaration: { ...fixed, contentKey: 'x'.repeat(DESIGNER_PROFILE_LIMITS.maxStringLength + 1) },
        code: 'DESIGNER_PROFILE_STRING_LIMIT_EXCEEDED',
        documented: 'an overlong `contentKey` reports `DESIGNER_PROFILE_STRING_LIMIT_EXCEEDED`',
      },
    ] as const;

    for (const row of cases) {
      expect(captureShapeDiagnostic({ shape: row.declaration }), row.name).toBe(row.code);
      expect(section, row.name).toContain(row.documented);
    }
  });

  test('[P1] qualifies fixed precedence and resizable clamping against public behavior', () => {
    const declarations = validateDesignerShapeDeclarations({
      fixed: { geometry: 'rectangle', sizing: { mode: 'fixed', width: 120.5, height: 60.25 } },
      resizable: {
        geometry: 'rectangle',
        sizing: { mode: 'resizable', initialWidth: 80, initialHeight: 40, minWidth: 50, maxWidth: 100 },
      },
      circle: {
        geometry: 'circle',
        sizing: { mode: 'resizable', initialWidth: 40, initialHeight: 40, minWidth: 20, minHeight: 20, maxWidth: 90, maxHeight: 90 },
      },
    });
    const fixed = resolveDesignerShape('fixed', declarations.fixed, { width: 900, height: 700 });
    expect(fixed).toMatchObject({ size: { width: 120.5, height: 60.25 } });
    expect(fixed).not.toHaveProperty('resize');
    expect(constrainWorkflowRendererShapeSize(fixed, { width: 900, height: 700 })).toEqual(fixed.size);
    const resizable = resolveDesignerShape('resizable', declarations.resizable);
    expect(constrainWorkflowRendererShapeSize(resizable, { width: 150, height: 1 }))
      .toEqual({ width: 100, height: 1 });
    const circle = resolveDesignerShape('circle', declarations.circle);
    expect(constrainWorkflowRendererShapeSize(circle, { width: 30, height: 100 }))
      .toEqual({ width: 90, height: 90 });
    expect(resolveDesignerShape('resizable', declarations.resizable).size).toEqual({ width: 80, height: 40 });
    expect(resolveDesignerShape('resizable', declarations.resizable, { width: 150, height: 30 }).size)
      .toEqual({ width: 100, height: 30 });
    expect(resolveDesignerShape('circle', declarations.circle, { width: 30, height: 70 }).size)
      .toEqual({ width: 70, height: 70 });

    expect(section).toContain('any host `WorkflowDesign.nodes[*].size` is ignored');
    expect(section).toContain('shape-less node is not equivalent');
    expect(section).toContain('uses the host design size when present, otherwise its initial dimensions');
  });

  ;

  test('[P1] serves the complete section once at the stable MCP resource without count drift', async () => {
    const server = createWorkflowDesignerMcpServer();
    const client = new Client({ name: 'shape-sizing-documentation-test', version: '1.0.0' });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    try {
      await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
      const uri = 'bwd://docs/designer-profile-contract';
      const listed = await client.listResources();
      expect(listed.resources.filter(resource => resource.uri === uri)).toHaveLength(1);
      const read = await client.readResource({ uri });
      expect(read.contents).toEqual([expect.objectContaining({ uri, text: document.content })]);
      const returnedText = textContent(read.contents);
      expect(returnedText.match(/^## Shapes and sizing$/gm) ?? []).toHaveLength(1);

      const catalog = await client.readResource({ uri: 'bwd://catalog/documentation' });
      const parsedCatalog: unknown = JSON.parse(textContent(catalog.contents));
      expect(parsedCatalog).toEqual(expect.objectContaining({ schemaVersion: 2, entries: expect.any(Array) }));
      if (typeof parsedCatalog !== 'object' || parsedCatalog === null || !('entries' in parsedCatalog)
        || !Array.isArray(parsedCatalog.entries)) {
        throw new Error('The MCP documentation catalog lacks its entries array.');
      }
      const shapesRow: unknown = parsedCatalog.entries.find((row: unknown) =>
        typeof row === 'object' && row !== null && 'topicId' in row && row.topicId === 'customization'
        && 'kind' in row && row.kind === 'profile-field'
        && 'fieldPaths' in row && Array.isArray(row.fieldPaths) && row.fieldPaths.includes('$.shapes'));
      if (typeof shapesRow !== 'object' || shapesRow === null || !('uri' in shapesRow)
        || typeof shapesRow.uri !== 'string') {
        throw new Error('The documentation catalog does not index the $.shapes field.');
      }
      const fragment: unknown = JSON.parse(textContent(
        (await client.readResource({ uri: shapesRow.uri })).contents,
      ));
      expect(fragment).toEqual(expect.objectContaining({
        entries: expect.arrayContaining([expect.objectContaining({
          kind: 'profile-field',
          topicId: 'customization',
          topicVersion: '1.7.0',
          fieldPath: '$.shapes',
        })]),
      }));
    } finally {
      await Promise.allSettled([client.close(), server.close()]);
    }
  });
});

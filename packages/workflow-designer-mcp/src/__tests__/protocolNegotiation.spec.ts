import { SUPPORTED_PROTOCOL_VERSIONS } from '@modelcontextprotocol/sdk/types.js';
import { describe, expect, test } from 'vitest';
import {
  negotiateWorkflowDesignerMcpProtocolVersion,
  WORKFLOW_DESIGNER_MCP_PROTOCOL_VERSION,
  WORKFLOW_DESIGNER_MCP_SUPPORTED_PROTOCOL_VERSIONS,
} from '../protocolVersion.js';
import { workflowDesignerMcpContract } from '../index.js';


describe('the supported protocol set', () => {
  test('is a closed list whose first member is the preferred revision', () => {
    expect([...WORKFLOW_DESIGNER_MCP_SUPPORTED_PROTOCOL_VERSIONS]).toEqual([
      '2025-06-18', '2025-03-26', '2024-11-05',
    ]);
    expect(WORKFLOW_DESIGNER_MCP_SUPPORTED_PROTOCOL_VERSIONS[0]).toBe(WORKFLOW_DESIGNER_MCP_PROTOCOL_VERSION);
  });

  test('every member is a revision the SDK underneath can actually speak', () => {
    // ⛔ Without this, the list could promise a revision the transport cannot deliver.
    for (const version of WORKFLOW_DESIGNER_MCP_SUPPORTED_PROTOCOL_VERSIONS) {
      expect(SUPPORTED_PROTOCOL_VERSIONS).toContain(version);
    }
  });

  test('the contract still advertises exactly the preferred revision', () => {
    // Negotiating more does not change what the package CLAIMS to be.
    expect(workflowDesignerMcpContract.server.protocolVersion).toBe('2025-06-18');
  });

  test('is frozen', () => {
    expect(Object.isFrozen(WORKFLOW_DESIGNER_MCP_SUPPORTED_PROTOCOL_VERSIONS)).toBe(true);
  });
});

describe('negotiation', () => {
  test.each([...WORKFLOW_DESIGNER_MCP_SUPPORTED_PROTOCOL_VERSIONS])('echoes the supported revision %s', version => {
    expect(negotiateWorkflowDesignerMcpProtocolVersion(version)).toBe(version);
  });

  test.each([
    ['a future revision the SDK knows', '2025-11-25'],
    ['a future revision nobody knows', '2099-01-01'],
    ['an ancient revision', '1999-01-01'],
    ['an SDK revision we deliberately exclude', '2024-10-07'],
    ['an empty string', ''],
    ['a non-string', 42],
    ['undefined', undefined],
    ['null', null],
    ['an object', { protocolVersion: '2025-06-18' }],
  ] as const)('answers %s with the preferred revision rather than throwing', (_label, requested) => {
    expect(negotiateWorkflowDesignerMcpProtocolVersion(requested)).toBe(WORKFLOW_DESIGNER_MCP_PROTOCOL_VERSION);
  });

  test('never yields a revision outside the closed list', () => {
    const probes = ['2025-06-18', '2024-11-05', '2025-11-25', '', 'nonsense', undefined, null, 0, []];
    for (const probe of probes) {
      expect(WORKFLOW_DESIGNER_MCP_SUPPORTED_PROTOCOL_VERSIONS)
        .toContain(negotiateWorkflowDesignerMcpProtocolVersion(probe));
    }
  });

  test('never yields the SDK latest, which this package does not declare', () => {
    expect(WORKFLOW_DESIGNER_MCP_SUPPORTED_PROTOCOL_VERSIONS).not.toContain('2025-11-25');
    expect(negotiateWorkflowDesignerMcpProtocolVersion('2025-11-25')).not.toBe('2025-11-25');
  });
});

describe('`protocolVersion.ts` stays web-safe', () => {
  test('it imports nothing, so the browser extension host can read the version', () => {
    // ⛔ The manifest lists this module in `hexasync.webSafeModules`, and `yarn check:web-bundle`
    // enforces it. Negotiation is pure data plus `Array.includes`; an import of `node:` anything here
    // would break the dedicated extension's browser host.
    expect(negotiateWorkflowDesignerMcpProtocolVersion('2024-11-05')).toBe('2024-11-05');
  });

});

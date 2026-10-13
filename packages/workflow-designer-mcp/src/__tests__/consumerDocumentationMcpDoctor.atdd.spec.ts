import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { consumerDocumentationBundle } from '@beehexa/workflow-designer-docs';
import { afterAll, describe, expect, test } from 'vitest';
import {
  generateWorkflowDesignerMcpRegistration,
  installWorkflowDesignerMcpRegistration,
  resolveWorkflowDesignerMcpLaunchDescriptor,
  runWorkflowDesignerMcpDoctor,
  workflowDesignerMcpContract,
  type WorkflowDesignerMcpDoctorReport,
} from '../index.js';
import { createInSessionWorkflowDesignerMcpDoctorReport } from '../clientRegistration.js';
import { WORKFLOW_DESIGNER_MCP_PACKAGE_VERSION } from '../packageVersion.js';
import { createWorkflowDesignerMcpServer } from '../server.js';
import { WorkflowDesignerStdioTransport } from '../stdioTransport.js';

const DOCUMENT_ID = 'mcp-contract-surface';
const DOCTOR_HEADING = '## Doctor report interpretation';
const SCENARIO_HEADING = '### I/O matrix';
const CHECK_HEADING = '### Ordered checks';
const SCENARIOS = Object.freeze([
  'out-of-session-healthy',
  'out-of-session-prerequisite-failure',
  'in-session',
  'semantic-parity-gate',
]);
const MODE_UNMEASURABLE = 'not-observable-in-this-mode';
const CONDITIONALLY_UNMEASURABLE = 'may-be-unavailable';
const MEASURED = 'measured';
const CHECK_SEMANTICS = Object.freeze({
  'client-compatibility': Object.freeze({
    diagnostic: 'DESIGNER_MCP_CLIENT_VERSION_UNTESTED',
    pass: 'compatible-registration-or-evidenced-client',
    unknown: 'client-evidence-unavailable',
    action: 'use-evidenced-client-and-rerun',
  }),
  'config-registration': Object.freeze({
    diagnostic: 'DESIGNER_MCP_CLIENT_CONFIG_INVALID',
    pass: 'trusted-saved-entry-matches',
    unknown: 'active-session-cannot-read-client-config',
    action: 'repair-registration-and-rerun-cli',
  }),
  'executable-resolution': Object.freeze({
    diagnostic: 'DESIGNER_MCP_DOCTOR_EXECUTABLE_NOT_FOUND',
    pass: 'runtime-command-resolves',
    unknown: 'trusted-launch-command-unavailable',
    action: 'repair-runtime-command-and-rerun',
  }),
  'version-cohort': Object.freeze({
    diagnostic: 'DESIGNER_MCP_DOCTOR_VERSION_MISMATCH',
    pass: 'observed-version-sources-agree',
    unknown: 'child-or-manifest-observation-unavailable',
    action: 'restore-matching-version-cohort-and-rerun',
  }),
  'protocol-negotiation': Object.freeze({
    diagnostic: 'DESIGNER_MCP_DOCTOR_PROTOCOL_NEGOTIATION_FAILED',
    pass: 'required-negotiated-revision-observed',
    unknown: 'negotiated-revision-observation-unavailable',
    action: 'restore-negotiation-observation-and-rerun',
  }),
  'docs-resources': Object.freeze({
    diagnostic: 'DESIGNER_MCP_DOCTOR_DOCS_RESOURCES_INCOMPLETE',
    pass: 'canonical-document-resources-complete',
    unknown: 'content-probe-interrupted-or-blocked',
    action: 'restore-probe-then-repair-resource-declarations',
  }),
  'prompt-recipes': Object.freeze({
    diagnostic: 'DESIGNER_MCP_DOCTOR_PROMPT_RECIPES_INCOMPLETE',
    pass: 'canonical-prompt-recipes-complete',
    unknown: 'content-probe-interrupted-or-blocked',
    action: 'restore-probe-then-repair-prompt-declarations',
  }),
  'example-catalog': Object.freeze({
    diagnostic: 'DESIGNER_MCP_DOCTOR_EXAMPLE_CATALOG_INCOMPLETE',
    pass: 'canonical-example-metadata-complete',
    unknown: 'content-probe-interrupted-or-blocked',
    action: 'restore-probe-then-repair-example-catalog',
  }),
  'profile-validation': Object.freeze({
    diagnostic: 'DESIGNER_MCP_DOCTOR_PROFILE_VALIDATION_FAILED',
    pass: 'starter-profile-validates-cleanly',
    unknown: 'content-probe-interrupted-or-blocked',
    action: 'restore-probe-then-repair-profile-validation',
  }),
  'trace-baseline': Object.freeze({
    diagnostic: 'DESIGNER_MCP_DOCTOR_TRACE_BASELINE_FAILED',
    pass: 'canonical-connectivity-trace-produced',
    unknown: 'content-probe-blocked-or-in-session-compile-unavailable',
    action: 'restore-probe-or-repair-trace-and-rerun-cli',
  }),
  'workspace-access': Object.freeze({
    diagnostic: 'DESIGNER_MCP_DOCTOR_WORKSPACE_INACCESSIBLE',
    pass: 'effective-working-directory-accessible',
    unknown: 'registration-blocks-directory-observation',
    action: 'repair-registration-before-directory-or-permissions',
  }),
  'baseline-tool-call': Object.freeze({
    diagnostic: 'DESIGNER_MCP_DOCTOR_BASELINE_CALL_FAILED',
    pass: 'baseline-status-contract-succeeds',
    unknown: 'initialized-child-unavailable',
    action: 'restore-initialization-and-baseline-contract',
  }),
  'clean-shutdown': Object.freeze({
    diagnostic: 'DESIGNER_MCP_DOCTOR_UNCLEAN_SHUTDOWN',
    pass: 'same-probed-child-exits-zero',
    unknown: 'shutdown-not-reached-or-in-session-unobservable',
    action: 'restore-probe-or-repair-child-exit-and-rerun-cli',
  }),
} satisfies Readonly<Record<string, Readonly<{
  diagnostic: string;
  pass: string;
  unknown: string;
  action: string;
}>>>);

type MarkdownRow = Readonly<Record<string, string>>;
type DoctorDocumentation = Readonly<{
  scenarios: readonly MarkdownRow[];
  checks: readonly MarkdownRow[];
}>;
type DoctorAuthorities = Readonly<{
  healthy: WorkflowDesignerMcpDoctorReport;
  blocked: WorkflowDesignerMcpDoctorReport;
  inSession: WorkflowDesignerMcpDoctorReport;
  unavailableObservations: WorkflowDesignerMcpDoctorReport;
}>;

const temporaryRoots = new Set<string>();

afterAll(async () => {
  await Promise.all([...temporaryRoots].map(root => rm(root, { recursive: true, force: true })));
});

const unquoteCode = (value: string): string => {
  const match = /^`([^`]*)`$/u.exec(value.trim());
  return match?.[1] ?? value.trim();
};

const cells = (line: string): readonly string[] => line
  .trim()
  .replace(/^\||\|$/gu, '')
  .split('|')
  .map(unquoteCode);

const tableUnder = (
  content: string,
  heading: string,
  requiredColumns: readonly string[],
): readonly MarkdownRow[] => {
  const lines = content.split('\n');
  const doctorIndex = lines.findIndex(line => line.trim() === DOCTOR_HEADING);
  if (doctorIndex < 0) throw new Error(`Missing structured Doctor section: ${DOCTOR_HEADING}`);
  const headingIndex = lines.findIndex(
    (line, index) => index > doctorIndex && line.trim() === heading,
  );
  if (headingIndex < 0) throw new Error(`Missing structured Doctor table: ${heading}`);
  const headerIndex = lines.findIndex(
    (line, index) => index > headingIndex && line.trim().startsWith('|'),
  );
  if (headerIndex < 0 || !/^\|(?:\s*:?-+:?\s*\|)+$/u.test(lines[headerIndex + 1]?.trim() ?? '')) {
    throw new Error(`Missing Markdown table beneath ${heading}`);
  }
  const headers = cells(lines[headerIndex]!);
  for (const column of requiredColumns) {
    if (!headers.includes(column)) throw new Error(`Table beneath ${heading} lacks ${column}`);
  }
  const rows: MarkdownRow[] = [];
  for (let index = headerIndex + 2; index < lines.length && lines[index]!.trim().startsWith('|'); index += 1) {
    const values = cells(lines[index]!);
    rows.push(Object.freeze(Object.fromEntries(
      headers.map((header, cellIndex) => [header, values[cellIndex] ?? '']),
    )));
  }
  return Object.freeze(rows);
};

const parseDoctorDocumentation = (content: string): DoctorDocumentation => Object.freeze({
  scenarios: tableUnder(content, SCENARIO_HEADING, [
    'Scenario', 'Shape', 'Aggregation', 'Unknown policy', 'Next action',
  ]),
  checks: tableUnder(content, CHECK_HEADING, [
    'Check', 'External observation', 'In-session observation', 'Pass meaning',
    'Pass marker', 'Failure diagnostic', 'Unknown reason', 'Unknown marker',
    'Next action', 'Action marker',
  ]),

});

const chapterContent = (): string => {
  const chapter = consumerDocumentationBundle.find(document => document.id === DOCUMENT_ID);
  expect(chapter, `Missing authored chapter bwd://docs/${DOCUMENT_ID}`).toBeDefined();
  return chapter?.content ?? '';
};

const reportFromToolResult = (result: unknown): WorkflowDesignerMcpDoctorReport => {
  if (result === null || typeof result !== 'object' || !('content' in result)
    || !Array.isArray(result.content)) {
    throw new Error('bwd_doctor did not return a content-bearing tool result.');
  }
  const first = result.content[0] as Readonly<{ type?: unknown; text?: unknown }> | undefined;
  if (first?.type !== 'text' || typeof first.text !== 'string') {
    throw new Error('bwd_doctor did not return one text envelope.');
  }
  const envelope = JSON.parse(first.text) as Readonly<{ kind?: unknown; data?: unknown }>;
  if (envelope.kind !== 'client-doctor' || envelope.data === null || typeof envelope.data !== 'object') {
    throw new Error('bwd_doctor did not return a client-doctor report.');
  }
  return envelope.data as WorkflowDesignerMcpDoctorReport;
};

const publicInSessionReport = async (): Promise<WorkflowDesignerMcpDoctorReport> => {
  const stdin = new PassThrough();
  const stdout = new PassThrough();
  const transport = new WorkflowDesignerStdioTransport(stdin, stdout, 1_048_576);
  const server = createWorkflowDesignerMcpServer();
  let buffer = '';
  const responses = new Map<number, Readonly<Record<string, unknown>>>();
  const waiters = new Map<number, (response: Readonly<Record<string, unknown>>) => void>();
  stdout.setEncoding('utf8');
  stdout.on('data', chunk => {
    buffer += String(chunk);
    for (;;) {
      const newline = buffer.indexOf('\n');
      if (newline < 0) break;
      const line = buffer.slice(0, newline);
      buffer = buffer.slice(newline + 1);
      if (line.length === 0) continue;
      const response = JSON.parse(line) as Readonly<Record<string, unknown>>;
      if (typeof response.id !== 'number') continue;
      responses.set(response.id, response);
      waiters.get(response.id)?.(response);
      waiters.delete(response.id);
    }
  });
  const responseFor = (id: number): Promise<Readonly<Record<string, unknown>>> => {
    const current = responses.get(id);
    if (current !== undefined) return Promise.resolve(current);
    const { promise, resolve } = Promise.withResolvers<Readonly<Record<string, unknown>>>();
    waiters.set(id, resolve);
    return promise;
  };
  await server.connect(transport);
  stdin.write(`${JSON.stringify({
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'Visual Studio Code', version: '1.139.1' },
    },
  })}\n`);
  await responseFor(1);
  stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
  stdin.write(`${JSON.stringify({
    jsonrpc: '2.0',
    id: 2,
    method: 'tools/call',
    params: { name: 'bwd_doctor', arguments: {} },
  })}\n`);
  try {
    const response = await responseFor(2);
    return reportFromToolResult(response.result);
  } finally {
    await server.close();
  }
};

let authorityPromise: Promise<DoctorAuthorities> | undefined;
const doctorAuthorities = (): Promise<DoctorAuthorities> => {
  authorityPromise ??= (async () => {
    const root = await mkdtemp(join(tmpdir(), 'bwd-story-77-doctor-'));
    temporaryRoots.add(root);
    const targetPath = join(root, 'mcp.json');
    const registration = generateWorkflowDesignerMcpRegistration({
      clientId: 'vscode-copilot',
      clientVersion: '1.139.1',
      platform: 'linux',
      scope: 'workspace',
      launch: resolveWorkflowDesignerMcpLaunchDescriptor(),
    });
    expect(registration.status).toBe('supported');
    expect(await installWorkflowDesignerMcpRegistration({
      registration,
      targetPath,
      expectedTargetSha256: 'absent',
    })).toMatchObject({ status: 'installed', diagnostics: [] });

    const healthy = await runWorkflowDesignerMcpDoctor({
      registration,
      targetPath,
      workspacePath: root,
    });
    const blocked = await runWorkflowDesignerMcpDoctor({
      registration: Object.freeze({
        ...registration,
        evidenceId: 'not-admitted-by-the-client-matrix',
      }),
      targetPath: join(root, 'must-not-be-read.json'),
      workspacePath: join(root, 'must-not-be-read'),
    });
    const [inSession, unavailableObservations] = await Promise.all([
      publicInSessionReport(),
      createInSessionWorkflowDesignerMcpDoctorReport({
        clientName: 'unrecognized consumer display name',
        clientVersion: 'unknown',
        negotiatedProtocolVersion: undefined,
        declaredResourceUris: workflowDesignerMcpContract.resources.map(resource => resource.uri),
        advertisedPackageVersion: WORKFLOW_DESIGNER_MCP_PACKAGE_VERSION,
        baselineCallPassed: true,
      }),
    ]);
    return Object.freeze({ healthy, blocked, inSession, unavailableObservations });
  })();
  return authorityPromise;
};

const assertScenarioContract = (documentation: DoctorDocumentation): void => {
  expect(documentation.scenarios.map(row => row.Scenario)).toEqual(SCENARIOS);
  expect(documentation.scenarios).toEqual([
    {
      Scenario: 'out-of-session-healthy',
      Shape: 'all-checks-in-source-order',
      Aggregation: 'all-pass-is-healthy',
      'Unknown policy': 'none',
      'Next action': 'none',
    },
    {
      Scenario: 'out-of-session-prerequisite-failure',
      Shape: 'all-checks-in-source-order',
      Aggregation: 'any-fail-is-unhealthy',
      'Unknown policy': 'blocked-is-could-not-measure-never-pass',
      'Next action': 'repair-earliest-failed-prerequisite-and-rerun',
    },
    {
      Scenario: 'in-session',
      Shape: 'all-checks-in-source-order',
      Aggregation: 'fail-before-unknown-before-healthy',
      'Unknown policy': 'unavailable-observation-is-could-not-measure-never-pass',
      'Next action': 'inspect-reason-repair-and-rerun',
    },
    {
      Scenario: 'semantic-parity-gate',
      Shape: 'gate-rejects-drift',
      Aggregation: 'review-required',
      'Unknown policy': 'never-infer-pass',
      'Next action': 'deliberate-source-review',
    },
  ]);
};

const assertDoctorContract = (
  documentation: DoctorDocumentation,
  authorities: DoctorAuthorities,
): void => {
  assertScenarioContract(documentation);
  const authoritativeIds = authorities.healthy.checks.map(check => check.id);
  expect(authorities.healthy.status).toBe('healthy');
  expect(authorities.healthy.checks.every(check => check.status === 'pass')).toBe(true);
  expect(authorities.blocked.status).toBe('unhealthy');
  expect(authorities.blocked.checks.map(check => check.id)).toEqual(authoritativeIds);
  expect(authorities.blocked.checks.some(check => check.status === 'could-not-measure')).toBe(true);
  expect(authorities.inSession.checks.map(check => check.id)).toEqual(authoritativeIds);
  expect(authorities.unavailableObservations.checks.map(check => check.id)).toEqual(authoritativeIds);

  expect(documentation.checks.map(row => row.Check)).toEqual(authoritativeIds);
  expect(new Set(documentation.checks.map(row => row.Check)).size).toBe(authoritativeIds.length);

  const inSessionById = new Map(authorities.inSession.checks.map(check => [check.id, check]));
  const unavailableById = new Map(
    authorities.unavailableObservations.checks.map(check => [check.id, check]),
  );
  for (const row of documentation.checks) {
    const semantics = CHECK_SEMANTICS[row.Check as keyof typeof CHECK_SEMANTICS];
    expect(semantics, row.Check).toBeDefined();
    const expectedExternal = row.Check === 'client-compatibility' || row.Check === 'config-registration'
      ? MEASURED
      : CONDITIONALLY_UNMEASURABLE;
    expect(row['External observation'], row.Check).toBe(expectedExternal);
    const regular = inSessionById.get(row.Check);
    const unavailable = unavailableById.get(row.Check);
    expect(regular, row.Check).toBeDefined();
    expect(unavailable, row.Check).toBeDefined();
    const expectedMode = regular?.status === 'could-not-measure'
      ? MODE_UNMEASURABLE
      : unavailable?.status === 'could-not-measure' || row.Check === 'version-cohort'
        ? CONDITIONALLY_UNMEASURABLE
        : MEASURED;
    expect(row['In-session observation'], row.Check).toBe(expectedMode);
    expect(row['Pass meaning'].length, row.Check).toBeGreaterThan(0);
    expect(row['Pass marker'], row.Check).toBe(semantics?.pass);
    expect(row['Failure diagnostic'], row.Check).toBe(semantics?.diagnostic);
    expect(row['Unknown reason'].length, row.Check).toBeGreaterThan(0);
    expect(row['Unknown marker'], row.Check).toBe(semantics?.unknown);
    expect(row['Next action'].length, row.Check).toBeGreaterThan(0);
    expect(row['Action marker'], row.Check).toBe(semantics?.action);
  }
};

describe('Story 7.7 Doctor documentation semantic parity (ATDD)', () => {
  test('[P0] derives exact Doctor identity and order from a healthy public report', async () => {
    const authorities = await doctorAuthorities();
    assertDoctorContract(parseDoctorDocumentation(chapterContent()), authorities);
  }, 30_000);

  test('[P0] documents unhealthy prerequisite blocking without converting unknowns to passes', async () => {
    const authorities = await doctorAuthorities();
    expect(authorities.blocked.checks).toHaveLength(authorities.healthy.checks.length);
    expect(authorities.blocked.checks.filter(check => check.status === 'fail').length).toBeGreaterThan(0);
    expect(authorities.blocked.checks.filter(check => check.status === 'could-not-measure').length)
      .toBeGreaterThan(0);
    assertDoctorContract(parseDoctorDocumentation(chapterContent()), authorities);
  }, 30_000);

  test('[P0] distinguishes public in-session measurements from mode and evidence unknowns', async () => {
    const authorities = await doctorAuthorities();
    expect(authorities.inSession.status).toBe('could-not-measure');
    expect(authorities.unavailableObservations.status).toBe('could-not-measure');
    expect(authorities.inSession.checks.find(check => check.id === 'protocol-negotiation'))
      .toMatchObject({ status: 'pass', diagnostics: [] });
    expect(authorities.unavailableObservations.checks.find(check => check.id === 'client-compatibility'))
      .toMatchObject({ status: 'could-not-measure', diagnostics: [], observed: { reason: expect.any(String) } });
    expect(authorities.unavailableObservations.checks.find(check => check.id === 'protocol-negotiation'))
      .toMatchObject({ status: 'could-not-measure', diagnostics: [], observed: { reason: expect.any(String) } });
    assertDoctorContract(parseDoctorDocumentation(chapterContent()), authorities);
  }, 30_000);

  test('[P0] rejects omission, duplication, order, mode, diagnostic, and semantic drift', async () => {
    const authorities = await doctorAuthorities();
    const documentation = parseDoctorDocumentation(chapterContent());
    const mutate = (checks: readonly MarkdownRow[]): DoctorDocumentation => ({
      ...documentation,
      checks,
    });
    const replace = (check: string, field: string, value: string): readonly MarkdownRow[] =>
      documentation.checks.map(row => row.Check === check ? { ...row, [field]: value } : row);
    expect(() => assertDoctorContract(mutate(documentation.checks.slice(1)), authorities)).toThrow();
    expect(() => assertDoctorContract(
      mutate([documentation.checks[0]!, ...documentation.checks]),
      authorities,
    )).toThrow();
    expect(() => assertDoctorContract(mutate([
      documentation.checks[1]!,
      documentation.checks[0]!,
      ...documentation.checks.slice(2),
    ]), authorities)).toThrow();
    expect(() => assertDoctorContract(
      mutate(replace('config-registration', 'In-session observation', MEASURED)),
      authorities,
    )).toThrow();
    expect(() => assertDoctorContract(mutate(replace(
      'docs-resources',
      'Failure diagnostic',
      CHECK_SEMANTICS['prompt-recipes'].diagnostic,
    )), authorities)).toThrow();
    expect(() => assertDoctorContract(mutate(replace(
      'docs-resources',
      'Pass marker',
      CHECK_SEMANTICS['prompt-recipes'].pass,
    )), authorities)).toThrow();
    expect(() => assertDoctorContract(mutate(replace(
      'docs-resources',
      'Action marker',
      CHECK_SEMANTICS['prompt-recipes'].action,
    )), authorities)).toThrow();
  }, 30_000);
});

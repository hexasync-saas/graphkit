export const WORKFLOW_DESIGNER_EXTENSION_ID =
  'beehexa-corp.workflow-designer-vscode' as const;
export const WORKFLOW_DESIGNER_RELEASE_COHORT_DIAGNOSTIC =
  'DESIGNER_RELEASE_COHORT_INCOMPATIBLE' as const;

/**
 * The FROZEN command surface, as thirteen descriptors.
 *
 * ⛔ THE IDS ARE FROZEN; ONLY TITLES TRACK THE EPIC. `epics.md` quotes user-visible TITLES, never
 * command ids, so the 2026-10-01 Epic 4 restructure re-worded Story 4.1 AC-1 without licensing a
 * rename. Renaming any of the twelve existing ids would break `activationEvents`, every ATDD spec,
 * both host smokes (`scripts/vscode-*-smoke.cjs` key their results by FULL command id) and any user
 * keybinding, for no requirement the epic states. So `registerMcp` keeps its id and its title now
 * reads "Install MCP Knowledge Base", and exactly ONE id was added —
 * `beehexa.workflowDesigner.installIntellisensePack` — for the IntelliSense Pack AC-1 enumerates.
 *
 * ⛔ `runMcpDoctor` SURVIVES as a palette command even though AC-1 does not name it: Story 4.6 AC-3
 * requires Doctor to run after installation, and AC-1 enumerates a minimum rather than a maximum.
 */
export const WORKFLOW_DESIGNER_COMMANDS = Object.freeze([
  Object.freeze({
    id: 'beehexa.workflowDesigner.startPlayground',
    title: 'Beehexa Workflow Designer: Start Playground',
    when: 'beehexa.workflowDesigner.canRunProcesses && !beehexa.workflowDesigner.playgroundRunning',
  }),
  Object.freeze({
    id: 'beehexa.workflowDesigner.stopPlayground',
    title: 'Beehexa Workflow Designer: Stop Playground',
    when: 'beehexa.workflowDesigner.canRunProcesses && beehexa.workflowDesigner.playgroundRunning',
  }),
  Object.freeze({
    id: 'beehexa.workflowDesigner.openPlayground',
    title: 'Beehexa Workflow Designer: Open Playground',
    when: 'beehexa.workflowDesigner.canRunProcesses && beehexa.workflowDesigner.playgroundRunning',
  }),
  Object.freeze({
    id: 'beehexa.workflowDesigner.validateProfile',
    title: 'Beehexa Workflow Designer: Validate Profile',
    when: 'beehexa.workflowDesigner.canUseWorkspaceFs',
  }),
  Object.freeze({
    id: 'beehexa.workflowDesigner.importProfile',
    title: 'Beehexa Workflow Designer: Import Profile',
    when: 'beehexa.workflowDesigner.canUseWorkspaceFs',
  }),
  Object.freeze({
    id: 'beehexa.workflowDesigner.exportProfile',
    title: 'Beehexa Workflow Designer: Export Profile',
    when: 'beehexa.workflowDesigner.canUseWorkspaceFs',
  }),
  Object.freeze({
    id: 'beehexa.workflowDesigner.reloadProfile',
    title: 'Beehexa Workflow Designer: Reload Profile',
    when: 'beehexa.workflowDesigner.canUseWorkspaceFs',
  }),
  Object.freeze({
    id: 'beehexa.workflowDesigner.openProfileFolder',
    title: 'Beehexa Workflow Designer: Open Profile Folder',
    when: 'beehexa.workflowDesigner.canUseWorkspaceFs',
  }),
  Object.freeze({
    id: 'beehexa.workflowDesigner.installIntellisensePack',
    title: 'Beehexa Workflow Designer: Install IntelliSense Pack',
    /**
     * ⛔ `canUseWorkspaceFs`, NOT `canRunProcesses`. Installing the pack writes YAML schema
     * ASSOCIATIONS into user/workspace settings and reads bundled schema files; it spawns nothing.
     * Gating it on process capability would hide it in every browser host — code-server, vscode.dev,
     * Coder browser client — where Story 4.5 AC-1 explicitly requires it to work.
     */
    when: 'beehexa.workflowDesigner.canUseWorkspaceFs',
  }),
  Object.freeze({
    id: 'beehexa.workflowDesigner.installAiToolkit',
    title: 'Beehexa Workflow Designer: Install AI Toolkit',
    when: 'beehexa.workflowDesigner.canRunProcesses',
  }),
  Object.freeze({
    id: 'beehexa.workflowDesigner.registerMcp',
    title: 'Beehexa Workflow Designer: Install MCP Knowledge Base',
    when: 'beehexa.workflowDesigner.canRunProcesses',
  }),
  Object.freeze({
    id: 'beehexa.workflowDesigner.runMcpDoctor',
    title: 'Beehexa Workflow Designer: Run MCP Doctor',
    when: 'beehexa.workflowDesigner.canRunProcesses',
  }),
  Object.freeze({
    id: 'beehexa.workflowDesigner.openGuidelines',
    title: 'Beehexa Workflow Designer: Open Guidelines',
  }),
  Object.freeze({
    id: 'beehexa.workflowDesigner.showStatus',
    title: 'Beehexa Workflow Designer: Show Status',
  }),
] as const);

export type WorkflowDesignerCommandDescriptor =
  typeof WORKFLOW_DESIGNER_COMMANDS[number];
export type WorkflowDesignerCommandId = WorkflowDesignerCommandDescriptor['id'];

export const WORKFLOW_DESIGNER_CAPABILITY_KEYS = Object.freeze([
  'beehexa.workflowDesigner.canRunProcesses',
  'beehexa.workflowDesigner.canUseWorkspaceFs',
  'beehexa.workflowDesigner.playgroundRunning',
] as const);

export type WorkflowDesignerCapabilityKey =
  typeof WORKFLOW_DESIGNER_CAPABILITY_KEYS[number];

export const workflowDesignerExtensionContract = Object.freeze({
  apiVersion: 1 as const,
  extensionId: WORKFLOW_DESIGNER_EXTENSION_ID,
  commands: WORKFLOW_DESIGNER_COMMANDS,
  capabilityKeys: WORKFLOW_DESIGNER_CAPABILITY_KEYS,
  incompatibleCohortDiagnostic: WORKFLOW_DESIGNER_RELEASE_COHORT_DIAGNOSTIC,
});

const isInitialSnapshot = (history, currentVersion) =>
  history?.schemaVersion === 1
  && history.snapshots?.length === 1
  && history.snapshots[0]?.version === currentVersion;

export const selectRetainedDiagnosticHistory = ({
  candidates,
  currentVersion,
  proposedHistory,
  inspectBase,
}) => {
  for (const candidate of new Set(candidates)) {
    const result = inspectBase(candidate);
    if (result.status === 'unusable') continue;
    if (result.status === 'missing') {
      if (isInitialSnapshot(proposedHistory, currentVersion)) return proposedHistory;
      throw new Error(`Retained diagnostic catalogue history is missing at prior base ${candidate}.`);
    }
    try {
      return JSON.parse(result.text);
    } catch (error) {
      throw new Error(`Retained diagnostic catalogue history is invalid at prior base ${candidate}.`, {
        cause: error,
      });
    }
  }
  throw new Error(
    'No usable prior base is available for diagnostic catalogue history. Set '
    + 'WORKFLOW_DESIGNER_DIAGNOSTIC_HISTORY_BASE to a prior ancestor revision.',
  );
};

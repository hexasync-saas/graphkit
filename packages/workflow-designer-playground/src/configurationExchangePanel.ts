import {
  PLAYGROUND_CONFIGURATION_FILENAMES,
  PLAYGROUND_CONFIGURATION_MAX_FILE_BYTES,
  type PlaygroundConfigurationExchangeSession,
  type PlaygroundConfigurationImportPreview,
} from './configurationExchange.js';

/** Native, keyboard-accessible browser file I/O; no host bridge and no automatic multiple downloads. */
export const createConfigurationExchangePanel = (document: Document, session: PlaygroundConfigurationExchangeSession) => {
  const element = document.createElement('section');
  element.setAttribute('role', 'region');
  element.setAttribute('aria-label', 'Configuration import and export');
  const heading = document.createElement('h2'); heading.textContent = 'Import/Export';
  const description = document.createElement('p');
  description.textContent = 'Finished configuration is two files: designer.yaml (DesignerProfile.schemaVersion = 1) and workflow-design.json (WorkflowDesign.schemaVersion = 1, including positions and viewport). Download each, then select both together to import. Your application supplies the matching workflow source, framework components and host callbacks; these files contain no executable content or workflow source. Sample workflow bundles in the command palette are a different format.';
  const status = document.createElement('p');
  status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
  status.setAttribute('aria-label', 'Configuration exchange status');
  const view = document.defaultView;
  const downloads = document.createElement('div');
  const urls = new Set<string>();
  let disposed = false;
  let generation = 0;
  let pending: PlaygroundConfigurationImportPreview | null = null;
  for (const name of PLAYGROUND_CONFIGURATION_FILENAMES) {
    const download = document.createElement('button'); download.type = 'button'; download.textContent = `Download ${name}`;
    download.addEventListener('click', () => {
      try {
        const file = session.exportFiles().find(candidate => candidate.name === name)!;
        if (!view?.URL.createObjectURL) throw new Error('This browser does not support file downloads.');
        const url = view.URL.createObjectURL(new view.Blob([file.bytes.slice().buffer], { type: name.endsWith('.yaml') ? 'application/yaml' : 'application/json' }));
        urls.add(url);
        const link = document.createElement('a'); link.href = url; link.download = name; link.hidden = true;
        element.append(link); link.click(); link.remove();
        // Give the browser time to acquire the Blob; release it on timeout or panel disposal.
        view.setTimeout(() => { view.URL.revokeObjectURL(url); urls.delete(url); }, 1000);
        status.textContent = `Download requested: ${name}. Keep both configuration files together; the consumer supplies the workflow source.`;
      } catch (error) {
        status.textContent = `Export refused: ${error instanceof Error ? error.message : 'file could not be downloaded.'} Last-valid state is unchanged.`;
      }
    });
    downloads.append(download);
  }
  const label = document.createElement('label');
  label.textContent = 'Select designer.yaml and workflow-design.json together';
  const upload = document.createElement('input'); upload.type = 'file'; upload.multiple = true;
  upload.accept = '.yaml,.json'; upload.setAttribute('aria-label', label.textContent);
  label.append(upload);
  const previewSummary = document.createElement('p');
  previewSummary.setAttribute('aria-label', 'Configuration import preview');
  const activate = document.createElement('button'); activate.type = 'button'; activate.textContent = 'Activate configuration'; activate.disabled = true;
  const cancel = document.createElement('button'); cancel.type = 'button'; cancel.textContent = 'Cancel import'; cancel.disabled = true;
  const discard = () => {
    generation += 1;
    if (pending !== null) session.cancelImport(pending);
    pending = null;
    activate.disabled = true; cancel.disabled = true;
    previewSummary.textContent = ''; upload.value = '';
  };
  upload.addEventListener('change', () => {
    const files = Array.from(upload.files ?? []);
    discard();
    if (files.length === 0) { status.textContent = 'Import cancelled. Last-valid state is unchanged.'; return; }
    const current = generation;
    cancel.disabled = false;
    status.textContent = 'Reading configuration files; nothing has been activated.';
    void (async () => {
      try {
        if (files.length !== 2 || PLAYGROUND_CONFIGURATION_FILENAMES.some(name => files.filter(file => file.name === name).length !== 1)) {
          throw new Error('Select exactly designer.yaml and workflow-design.json; no missing, duplicate or extra files.');
        }
        const input = [];
        for (const file of files) {
          if (file.size > PLAYGROUND_CONFIGURATION_MAX_FILE_BYTES) throw new Error(`${file.name}: file exceeds the ${PLAYGROUND_CONFIGURATION_MAX_FILE_BYTES}-byte limit.`);
          input.push({ name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) });
          if (disposed || current !== generation) return;
        }
        const result = await session.prepareImport(input);
        if (disposed || current !== generation) { if (result.ok) session.cancelImport(result.preview); return; }
        if (!result.ok) throw new Error(result.reason);
        pending = result.preview;
        previewSummary.textContent = `Ready: designer.yaml (schemaVersion ${pending.profileSchemaVersion}) and workflow-design.json (schemaVersion ${pending.designSchemaVersion}) for workflow ${pending.workflowPath.join(' / ')}. ${pending.diagnostics.length} compiler diagnostics. Activation replaces profile and design together; your workflow source stays unchanged. Undo restores the previous configuration.`;
        activate.disabled = false;
        status.textContent = 'Preview ready. Activate configuration or Cancel import; last-valid state is still unchanged.';
      } catch (error) {
        if (disposed || current !== generation) return;
        discard();
        status.textContent = `Import refused: ${error instanceof Error ? error.message : 'configuration could not be read.'} Last-valid state is unchanged.`;
      }
    })();
  });
  upload.addEventListener('cancel', () => { discard(); status.textContent = 'Import cancelled. Last-valid state is unchanged.'; });
  cancel.addEventListener('click', () => { discard(); status.textContent = 'Import cancelled. Last-valid state is unchanged.'; });
  activate.addEventListener('click', () => {
    if (pending === null) return;
    const candidate = pending; pending = null;
    activate.disabled = true; cancel.disabled = true; upload.disabled = true;
    void session.activateImport(candidate).then(result => {
      if (disposed) return;
      discard(); upload.disabled = false;
      status.textContent = result.ok ? 'Configuration activated as one undoable edit. Workflow source is unchanged.'
        : `Import refused: ${result.reason} Last-valid state is unchanged.`;
    }, () => {
      if (disposed) return;
      discard(); upload.disabled = false;
      status.textContent = 'Import refused: configuration could not be activated. Last-valid state is unchanged.';
    });
  });
  element.append(heading, description, downloads, label, previewSummary, activate, cancel, status);
  return Object.freeze({ element, dispose: () => {
    disposed = true; discard();
    for (const url of urls) view?.URL.revokeObjectURL(url);
    urls.clear();
  } });
};

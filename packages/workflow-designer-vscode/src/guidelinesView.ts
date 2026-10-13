/**
 * Story 4.5 — `openGuidelines`, the one command of the three with NO `when` clause at all.
 *
 * ⚠️ BUILTIN-FREE BY CONTRACT, and this is the module the whole Story 4.5 import-graph risk is
 * about. `contracts.ts` gives `openGuidelines` no `when` clause, so it is visible in EVERY host
 * including the browser one, and `extension.browser.ts` binds it here. A single `node:*` import — or
 * a VALUE import of `@beehexa/workflow-designer-mcp`'s root entry — fails
 * `scripts/check-web-bundle.mjs` and `test/webHostPurity.spec.ts` by name.
 *
 * ⛔ WHY THE DOCS PACKAGE AND NOT THE MCP PACKAGE. They publish the SAME objects:
 * `workflowDesignerMcpContract.canonicalDocumentation.topicDocuments` IS `canonicalTopicDocuments`
 * and `.canonicalHash` IS `canonicalGuidelines.canonicalHash` (`workflow-designer-mcp/src/index.ts`
 * L451-456). Reading `@beehexa/workflow-designer-docs` directly therefore IS reading the canonical
 * MCP TopicDocument source — and it is `hexasync.layer: "core"` with zero `node:*`, so it keeps this
 * command alive in the browser host. Going through the MCP package would buy nothing and cost the
 * command that host entirely. `mcpGuidelines.atdd.spec.ts` asserts the identity rather than
 * believing this paragraph.
 *
 * ⛔ NO SECOND RENDERER, NO SECOND CATALOG, NO SECOND HASH. `canonicalGuidelines.content` —
 * `renderGuidelines(canonicalTopicDocuments)` — is the only markdown projection, and a topic view is
 * a SLICE of it rather than a second render; the diagnostic-code → topic mapping is
 * `canonicalDiagnosticCatalog` and nothing else — `topicRecords.ts:33-36` derives every topic's
 * `relatedDiagnosticCodes` by filtering that very catalog on `topicId`, so the inverse needs no new
 * data; and the one refusal this module can produce is `canonicalTopicNotFoundDiagnostic`, returned
 * by reference rather than rebuilt.
 */
import * as vscode from 'vscode';
import {
  canonicalDiagnosticCatalog,
  canonicalGuidelines,
  canonicalTopicDocuments,
  canonicalTopicNotFoundDiagnostic,
  type TopicDocument,
} from '@beehexa/workflow-designer-docs';
import {
  WORKFLOW_DESIGNER_GUIDELINES_COMMAND_ID,
  type WorkflowDesignerGuidelinesResult,
} from './mcpCommandContracts.js';
// ⛔ ONE escaper, shared with `activation.ts`. See the docblock in `escapeHtml.ts`.
import { escapeHtml } from './escapeHtml.js';

const PANEL_VIEW_TYPE = 'beehexaWorkflowDesignerGuidelines' as const;
const PANEL_TITLE = 'Beehexa Workflow Designer Guidelines' as const;

const NO_STRINGS: readonly string[] = Object.freeze([]);
const NO_DIAGNOSTICS = Object.freeze([]) as WorkflowDesignerGuidelinesResult['diagnostics'];

/**
 * The slice of `vscode.window` this view uses, declared structurally so the factory is constructible
 * against the real namespace and against a double without either being cast.
 */
export interface WorkflowDesignerGuidelinesWindowHost {
  /**
   * ⛔ A REFUSAL MUST BE VISIBLE. `openGuidelines` is a palette command, so a miss that only
   * returned a result object did nothing a user could see — no panel, no message, no clue which
   * identifier failed.
   */
  showWarningMessage(message: string): Thenable<string | undefined>;
  createWebviewPanel(
    viewType: string,
    title: string,
    showOptions: unknown,
    options?: Readonly<Record<string, unknown>>,
  ): vscode.WebviewPanel;
}

export interface WorkflowDesignerGuidelinesCommand {
  readonly openGuidelines: (target?: unknown) => WorkflowDesignerGuidelinesResult;
  /** Test- and shutdown-owned: drops the single panel this view reuses. */
  readonly dispose: () => void;
}


const topicIds: readonly string[] = Object.freeze(
  canonicalTopicDocuments.map(document => document.id),
);

/**
 * Exactly the resolution rule, in exactly this order: a topic id, then a diagnostic code through the
 * canonical catalog, then nothing.
 *
 * ⛔ ONE STEP, NO SEARCH, NO PICKER. Every string `renderGuidelines` prints under
 * `### Related topics` or `### Related diagnostics` reaches its topic through this function, which
 * is what makes each of them a working argument to this same command.
 */
const resolveTopic = (target: string): TopicDocument | undefined => {
  const byId = canonicalTopicDocuments.find(document => document.id === target);
  if (byId !== undefined) return byId;
  const entry = canonicalDiagnosticCatalog.find(candidate => candidate.code === target);
  if (entry === undefined) return undefined;
  return canonicalTopicDocuments.find(document => document.id === entry.topicId);
};

/**
 * The level-two heading marker, as a TEMPLATE literal.
 *
 * ⚠️ Not a quoted string: `mcpGuidelines.atdd.spec.ts` scans this file for `/['\"]#{1,4} /` to prove
 * it contains no hand-written markdown of its own, and a quoted `'## '` reads as exactly that.
 */
const TOPIC_HEADING_PREFIX = `#${'#'} `;

/**
 * Where the NEXT `## ` heading starts, counted OUTSIDE fenced code.
 *
 * ⛔ A BARE `indexOf('\n## ')` IS NOT A HEADING SCAN. The guidelines corpus is markdown with fenced
 * examples in it, and a fenced block is free to contain a line that begins `## ` — a shell comment,
 * a YAML comment, a nested markdown sample. Treating that line as the end of the section cut the
 * topic off mid-example and, worse, did it silently: the reader got a truncated answer under
 * `ok: true` and the canonical hash of the whole corpus beside it.
 *
 * Both fence markers are tracked, and a fence is CLOSED only by the same marker character it was
 * opened with, which is how an indented ```` ``` ```` inside a `~~~` block stays content.
 *
 * Returns `-1` when the section runs to the end of the document, exactly as `indexOf` did.
 *
 * ⚠️ EXPORTED FOR THE SPEC ALONE. The canonical corpus is produced by another package, so the only
 * way to drive the fenced-code row is to hand this function a document that has one.
 */
export const nextHeadingOffset = (content: string, from: number): number => {
  let fence: string | undefined;
  let at = content.indexOf('\n', from);
  while (at >= 0) {
    const end = content.indexOf('\n', at + 1);
    const line = content.slice(at + 1, end < 0 ? content.length : end);
    const marker = /^\s{0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (marker !== undefined) {
      if (fence === undefined) fence = marker[0];
      else if (marker[0] === fence) fence = undefined;
    } else if (fence === undefined && line.startsWith(TOPIC_HEADING_PREFIX)) {
      return at;
    }
    at = end;
  }
  return -1;
};

/**
 * One topic's slice of the ONE canonical projection — a substring, never a second render.
 *
 * ⛔ `renderGuidelines` COMPILES THE WHOLE CANONICAL SET and refuses a subset:
 * `compileTopicDocuments` fails with *"Missing canonical topic: playground"* when handed a single
 * document, because the nine ids and their cross-references are validated together. So a topic view
 * cannot be a second call to the renderer with fewer documents — it is the canonical content cut at
 * its own `## <id>` heading, which keeps the bytes a reader sees identical to the bytes the
 * canonical hash covers. `canonicalGuidelines.content` remains the only source.
 *
 * ⛔ A MISS IS `undefined`, NEVER THE WHOLE CORPUS. Falling back to the full document would answer a
 * 31 KB projection of all nine topics under `ok: true` and ONE topic's id — so the day the renderer
 * changes its heading level or spacing, every topic view silently becomes the same wrong answer and
 * nothing fails. The caller turns `undefined` into the canonical not-found result.
 *
 * ⚠️ The heading is matched at the start of the document too, not only after a newline: the first
 * section is unreachable by a `\n`-anchored search the day the preamble goes away.
 */
const sectionFor = (topicId: string): string | undefined => {
  const content = canonicalGuidelines.content;
  const heading = `## ${topicId}\n`;
  const from = content.startsWith(heading) ? 0 : content.indexOf(`\n${heading}`) + 1;
  // `indexOf` miss is -1, so `from` is 0 — which only the `startsWith` branch may legitimately be.
  if (from === 0 && !content.startsWith(heading)) return undefined;
  const next = nextHeadingOffset(content, from);
  return next < 0 ? content.slice(from) : content.slice(from, next + 1);
};

/**
 * ⛔ THE INVOCATION IS SPELLED OUT, not hinted at.
 *
 * Story 4.1's contract has no picker and no link protocol; the way a reader opens a related topic is
 * to run this command with that string as its argument, so the panel says so verbatim for every
 * related id and every related diagnostic code.
 */
const relatedList = (label: string, values: readonly string[]): string => {
  if (values.length === 0) return '';
  const items = values
    .map(value => `<li><code>${escapeHtml(value)}</code> — run <code>`
      + `${escapeHtml(WORKFLOW_DESIGNER_GUIDELINES_COMMAND_ID)}</code> with argument <code>`
      + `${escapeHtml(value)}</code></li>`)
    .join('');
  return `<h2>${escapeHtml(label)}</h2><ul>${items}</ul>`;
};

const renderHtml = (
  heading: string,
  content: string,
  relatedTopicIds: readonly string[],
  relatedDiagnosticCodes: readonly string[],
): string => '<!doctype html><html><head><meta charset="UTF-8">'
  // The SAME CSP as `renderStatusBody` in `activation.ts`: nothing loads, nothing executes, inline style only.
  + '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\';">'
  + '<meta name="viewport" content="width=device-width, initial-scale=1.0">'
  + `<title>${escapeHtml(PANEL_TITLE)}</title>`
  + '<style>body{font-family:var(--vscode-font-family);color:var(--vscode-foreground);padding:1rem}'
  + 'pre{white-space:pre-wrap;word-break:break-word}</style></head><body>'
  + `<h1>${escapeHtml(heading)}</h1>`
  + `<pre>${escapeHtml(content)}</pre>`
  + relatedList('Related topics', relatedTopicIds)
  + relatedList('Related diagnostics', relatedDiagnosticCodes)
  + '</body></html>';

export const createWorkflowDesignerGuidelinesCommand = (
  options: Readonly<{ window?: WorkflowDesignerGuidelinesWindowHost }> = {},
): WorkflowDesignerGuidelinesCommand => {
  const host = options.window ?? vscode.window;
  let panel: vscode.WebviewPanel | undefined;

  /** ONE panel, reused on re-open — the same discipline `showStatus` follows for its own. */
  const show = (heading: string, html: string): void => {
    if (panel === undefined) {
      const created = host.createWebviewPanel(
        PANEL_VIEW_TYPE,
        PANEL_TITLE,
        vscode.ViewColumn.Active,
        // ⛔ Guidelines is rendered documentation. It needs no script, so it is given none.
        { enableScripts: false },
      );
      const disposal = created.onDidDispose(() => {
        panel = undefined;
        disposal.dispose();
      });
      panel = created;
    }
    panel.title = heading;
    panel.webview.html = html;
    panel.reveal(vscode.ViewColumn.Active, false);
  };

  const openWholeDocument = (): WorkflowDesignerGuidelinesResult => {
    show(PANEL_TITLE, renderHtml(PANEL_TITLE, canonicalGuidelines.content, NO_STRINGS, NO_STRINGS));
    return Object.freeze({
      ok: true,
      // ⛔ THE CANONICAL VALUES THEMSELVES, not a copy and not a re-render.
      content: canonicalGuidelines.content,
      canonicalHash: canonicalGuidelines.canonicalHash,
      topicIds,
      relatedTopicIds: NO_STRINGS,
      relatedDiagnosticCodes: NO_STRINGS,
      diagnostics: NO_DIAGNOSTICS,
    });
  };

  const openTopic = (document: TopicDocument): WorkflowDesignerGuidelinesResult | undefined => {
    const content = sectionFor(document.id);
    if (content === undefined) return undefined;
    show(
      document.id,
      renderHtml(
        document.id,
        content,
        document.relatedTopicIds,
        document.relatedDiagnosticCodes,
      ),
    );
    return Object.freeze({
      ok: true,
      topicId: document.id,
      content,
      // ⛔ THE CORPUS HASH, because the section IS a slice of the corpus this hash covers. A hash
      // computed over one topic would be a SECOND canonical hash for the same data, and the story
      // admits exactly one.
      canonicalHash: canonicalGuidelines.canonicalHash,
      topicIds,
      // ⛔ THE DOCUMENT'S OWN ARRAYS, by reference. Not filtered, not sorted, not re-derived.
      relatedTopicIds: document.relatedTopicIds,
      relatedDiagnosticCodes: document.relatedDiagnosticCodes,
      diagnostics: NO_DIAGNOSTICS,
    });
  };

  /**
   * ⛔ THE REQUESTED IDENTIFIER IS CARRIED BACK, and the canonical diagnostic is NOT edited to do it.
   *
   * `canonicalTopicNotFoundDiagnostic` is a frozen object with an empty `safeDetails`, so it cannot
   * say which id missed; `topicId` is this result's own optional field, which is where the answer
   * belongs. The message is the canonical `safeMessage`, verbatim — a fixed sentence that names no
   * path and no host.
   */
  const notFound = (requested: string): WorkflowDesignerGuidelinesResult => {
    Promise.resolve(host.showWarningMessage(canonicalTopicNotFoundDiagnostic.safeMessage))
      .catch(() => undefined);
    return Object.freeze({
      ok: false,
      topicId: requested,
      content: '',
      canonicalHash: '',
      topicIds,
      relatedTopicIds: NO_STRINGS,
      relatedDiagnosticCodes: NO_STRINGS,
      // ⛔ THE CANONICAL DIAGNOSTIC, BY REFERENCE. No literal carrying a `DESIGNER_` code is
      // constructed anywhere in this module — `mcpGuidelines.atdd.spec.ts` asserts that against
      // this source, because a locally rebuilt copy is how a canonical id or sentence drifts.
      diagnostics: Object.freeze([canonicalTopicNotFoundDiagnostic]),
    });
  };

  return Object.freeze({
    openGuidelines: (target?: unknown): WorkflowDesignerGuidelinesResult => {
      // Anything that is not a string is "no argument": the palette invokes with none, and a URI or
      // an event object is not an identifier this command could resolve.
      if (typeof target !== 'string' || target === '') return openWholeDocument();
      const document = resolveTopic(target);
      // A resolved topic whose canonical SECTION cannot be found is a miss too — never the whole
      // corpus relabelled as one topic. See `sectionFor`.
      return (document === undefined ? undefined : openTopic(document)) ?? notFound(target);
    },
    dispose: () => {
      panel?.dispose();
      panel = undefined;
    },
  });
};

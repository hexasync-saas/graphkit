/**
 * The ONE HTML escaper this extension owns.
 *
 * ⛔ A SECOND COPY IS A SECOND POLICY. `activation.ts` (the status panel) and `guidelinesView.ts`
 * (the guidelines panel) both render untrusted text — a workspace label, a diagnostic message, a
 * slice of the canonical corpus — into a webview, and they each held their own identical five-rule
 * escaper. Two copies of a security-relevant function is the second-source-of-truth pattern both
 * modules' docblocks argue against: the day one of them learns a sixth rule, the other silently
 * keeps the hole. It lives here, imported by both, and it imports nothing itself.
 */
export const escapeHtml = (value: string): string => value
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll("'", '&#39;');

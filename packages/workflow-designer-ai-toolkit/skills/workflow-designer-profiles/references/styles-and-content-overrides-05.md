<!-- Canonical source: bwd://docs/styles-and-content-overrides; section 5 -->
## Trust boundary

React, Vue, and vanilla content registrations are trusted host-native executable code. They run with host privileges and are not sandboxed plugins. Exact registry keys select that code; because the host opted in, a registration may render markup, import code, perform network access, or otherwise use host capabilities. Runtime failure handling supplies diagnostics and fallbacks, not a security sandbox.

Workflow-authored values remain on the other side of that boundary. Broad content key strings are inert exact registry keys until trusted host code registers them. In designer-owned and default rendering, template-looking text, import-looking text, raw HTML or SVG, and URL-looking values never become templates, executable code, dynamic imports, markup, or network requests; fallback display values are emitted as text. A URL-looking content key is not rejected by Profile or Core merely for looking like a URL: it stays inert and, if unregistered after a shape resolves, follows the selected-key fallback above.

The Model visual-resource registry is a separate opt-in host policy. When a host explicitly routes candidates through `bootstrapVisualResourceRegistry`, that resolver denies remote, `data:`, `file:`, command, module, path, and raw-markup candidates by default and resolves an accessible fallback with a deterministic denial. Core and the default renderers do not automatically route content keys through this registry.

See [global styling](global-styling-01.md) for the complete 21-region disposition table, property mechanics, warning behavior, and inheritance.
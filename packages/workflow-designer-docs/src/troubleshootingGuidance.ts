export interface ReviewedTroubleshootingGuidance {
  readonly code: string;
  readonly topicId: string;
  readonly cause: string;
  readonly whatToChange: string;
  readonly authorities: readonly string[];
}

export const REVIEWED_TROUBLESHOOTING_GUIDANCE = [
  {
      "code": "DESIGNER_PROFILE_INVALID_INPUT",
      "cause": "The value at the diagnostic path fails a concrete DesignerProfile v1 grammar or domain check: examples include using the wrong record/array/scalar type, an empty or invalid-Unicode identifier, an invalid enum or boolean/integer, an out-of-range shape dimension, an invalid theme token/style value, an initial shape size outside its bounds, or unequal square/circle axes. The producer rejects the whole candidate rather than applying part of it.",
      "whatToChange": "Use the diagnostic path and safeMessage to replace that value with the required v1 form. In particular, use ordinary records/arrays, non-empty valid-Unicode identifiers, the published enum/token domains, finite in-range dimensions, fixed or resizable shape sizing, initial dimensions inside their bounds, and equal axes/bound pairs for square or circle shapes; then compile the corrected candidate again.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "customization"
      ],
      "topicId": "customization"
    },
  {
      "code": "DESIGNER_PROFILE_MISSING_FIELD",
      "cause": "A required field has no own property descriptor at the reported path. This covers required root, metadata, shape, sizing, rule, and other closed-profile fields; a custom theme with no parentId is also reported this way.",
      "whatToChange": "Add the exact field named by the diagnostic path as an own enumerable data property with a valid value. Do not supply it through inheritance or a getter; for a custom theme, set parentId to exactly one built-in or declared custom theme ID.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "customization"
      ],
      "topicId": "customization"
    },
  {
      "code": "DESIGNER_PROFILE_UNKNOWN_FIELD",
      "cause": "An own string key at the reported path is outside that record's closed v1 field set. The same code is used for unknown theme token keys and unknown theme style-region names; unknown properties inside a valid style region use DESIGNER_PROFILE_STYLE_PROPERTY_UNSUPPORTED instead.",
      "whatToChange": "Remove the key or rename it to the exact published field, semantic-token, or style-region key for that record. Do not retain extension fields in closed profile records; put host-owned generic JSON only in an implemented open-data field such as tokens or canvas when that is the intended data.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "customization"
      ],
      "topicId": "customization"
    },
  {
      "code": "DESIGNER_PROFILE_VERSION_UNSUPPORTED",
      "cause": "The profile presented to the direct profile compiler or core compatibility gate has no schemaVersion or a schemaVersion that is not exactly the supported DESIGNER_PROFILE_SCHEMA_VERSION (currently 1). YAML import emits the same code for an explicitly declared version other than 0 or 1; version 0 is the only legacy version the importer migrates automatically.",
      "whatToChange": "Produce a complete DesignerProfile v1 and set schemaVersion to 1; use the onboarding $.starterProfile/canonical starter-profile example as the known-valid base rather than only relabelling an incompatible document. For YAML v0, use prepareDesignerProfileYamlImport so its implemented v0-to-v1 migration runs. No automatic migration exists for any other version, so such a profile must be converted to the v1 contract before retrying.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "onboarding"
      ],
      "topicId": "onboarding"
    },
  {
      "code": "DESIGNER_GUIDELINE_TOPIC_NOT_FOUND",
      "cause": "A Guidelines request could not resolve its supplied identifier to a current canonical topic. The MCP bwd_explain and bwd_guidelines tools require an exact canonicalTopicDocuments id; the VS Code Guidelines command additionally accepts an exact diagnostic code and resolves it through the catalogue. Any other non-empty string produces this diagnostic.",
      "whatToChange": "List the current topics first by calling bwd_guidelines without topicId (or opening the whole Guidelines document), then retry with one exact published id: onboarding, playground, import-export, host-integration, customization, node-rules, connectivity, storage, or inline-content. In the VS Code command, an exact catalogue diagnostic code is also valid; free-text, aliases, and partial topic names are not implemented.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "onboarding"
      ],
      "topicId": "onboarding"
    },
  {
      "code": "DESIGNER_DOCUMENTATION_LOOKUP_NOT_FOUND",
      "cause": "A valid documentation request found no published entry. This occurs when bwd_explain receives a real topic id but a fieldPath that is not an exact field path on that TopicDocument, or when bwd_lookup finds no entry of the requested kind whose key, topic id, field path, or meaning contains the case-insensitive query.",
      "whatToChange": "For bwd_explain, omit fieldPath to retrieve the whole topic and copy an exact published field path before retrying. For bwd_lookup, inspect bwd://catalog/documentation and retry with the correct kind (shape, token, profile-field, capability, or diagnostic) and a published key or relevant substring; correcting only the query cannot find an entry filed under a different kind.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "onboarding"
      ],
      "topicId": "onboarding"
    },
  {
      "code": "DESIGNER_PROFILE_EXAMPLE_NOT_FOUND",
      "cause": "The bwd_generate_example tool received a non-empty exampleId that does not exactly equal any id in canonicalProfileExamples.",
      "whatToChange": "Read bwd://examples/profiles and retry with one exact published example id: connectivity, inline-content, node-rules, starter-profile, tokens-and-shape, theme, layout, semantic-tokens, node-template, or diagnostic-fix. The tool does not perform fuzzy matching or treat a topic id as an example id.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "onboarding"
      ],
      "topicId": "onboarding"
    },
  {
      "code": "DESIGNER_MCP_CLIENT_UNSUPPORTED",
      "cause": "MCP registration generation could not find the requested clientId in workflowDesignerMcpClientProfiles, or found a profile explicitly labelled unsupported. The current explicitly unsupported ids are claude-desktop, antigravity, and gemini-compatible; an arbitrary model or product name is also unsupported because it has no matrix row.",
      "whatToChange": "Use the exact id of a matrix host that is not labelled unsupported. For evidence-backed automatic registration/install, use vscode-copilot, claude-code, or codex and supply the truthful installed version and platform; cursor, windsurf, qwencode, and generic-stdio only produce manual guidance. Changing the version or retrying cannot make an unknown or explicitly unsupported client supported; that requires new admitted host evidence and a product matrix change.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "onboarding"
      ],
      "topicId": "onboarding"
    },
  {
      "code": "DESIGNER_MCP_CLIENT_VERSION_UNTESTED",
      "cause": "The clientId names a supported profile, but its clientVersion/platform pair has no admitted evidence row. Registration is manual/unverified with safe configuration and informational untested/manual guidance, no evidence ID and no automatic installation; missing evidence does not prove incompatibility.",
      "whatToChange": "Keep the truthful detected clientVersion and platform; never substitute a false measured version. Apply generated guidance by hand as unverified, or use an exact measured pair for guarded automatic installation. Request qualification or integration guidance through Beehexa's official channel or your contract without treating protocol compatibility as certification.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "onboarding"
      ],
      "topicId": "onboarding"
    },
  {
      "code": "DESIGNER_MCP_CLIENT_CONFIG_INVALID",
      "cause": "MCP registration generation, installation, or Doctor rejected configuration data that it cannot safely trust: invalid or oversized client/launch metadata, a launch descriptor outside the package-owned allow-list, a non-installable registration, a non-absolute target or invalid expected hash, malformed/unsafe JSON or TOML, a type collision, a symlink/non-canonical target, a missing or mismatched installed entry, or a configured value over the fixed byte, depth, or item limits. The producer records the narrower condition in safeDetails.reason.",
      "whatToChange": "Use safeDetails.reason to correct the rejected boundary. Generate the registration with generateWorkflowDesignerMcpRegistration for an evidence-backed exact client version and one of resolveWorkflowDesignerMcpLaunchDescriptor's package-owned launch modes; install only a supported non-stdio-descriptor registration at an explicit absolute, canonical, symlink-free target. Repair malformed JSON/TOML or table/entry type collisions, remove duplicate JSON keys, NUL/accessor/credential-shaped or over-limit launch data, and make the existing beehexa-workflow-designer entry exactly match the generated descriptor before running Doctor again.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "host-integration"
      ],
      "topicId": "host-integration"
    },
  {
      "code": "DESIGNER_MCP_CLIENT_CONFIG_STALE",
      "cause": "The target config no longer matches the reviewed expectedTargetSha256 (or it now exists when 'absent' was reviewed), either immediately after locking or in the second compare-and-swap check just before rename; the same code is used when the config lock stays busy through all acquisition attempts.",
      "whatToChange": "Read and review the current target again, regenerate the proposed merged registration against those bytes, and call installWorkflowDesignerMcpRegistration with the current SHA-256 (or 'absent' only if the target is still absent). Do not reuse the old preview/hash; if the lock remained busy, let the active writer finish and then review the resulting current file before a new install attempt.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "host-integration"
      ],
      "topicId": "host-integration"
    },
  {
      "code": "DESIGNER_MCP_CLIENT_CONFIG_WRITE_FAILED",
      "cause": "Atomic publication failed with an I/O error not classified as an unsafe target/config or stale compare-and-swap: for example, the lock, temporary file, fsync, directory open, or rename could not be completed. The installer removes its temporary file and does not report installation unless rename committed.",
      "whatToChange": "Make the explicit target's parent directory present and writable and ensure the filesystem permits creating the lock and temporary files and atomically renaming within that directory. Then read and review the target again and retry with its current SHA-256; do not bypass atomic publication or overwrite the file directly.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "host-integration"
      ],
      "topicId": "host-integration"
    },
  {
      "code": "DESIGNER_MCP_DOCTOR_EXECUTABLE_NOT_FOUND",
      "cause": "Doctor had a trusted launch descriptor but could not resolve its command to an executable regular file: extension-owned mode checks the absolute runtime path, while published-npx and global-bin modes search the Doctor process's PATH. In-session Doctor emits the same code when process.execPath cannot be resolved.",
      "whatToChange": "Restore the executable required by the selected launch mode: use a built package-owned dist/stdio.js with the extension runtime, put npx on PATH for published-npx, or put workflow-designer-mcp on PATH for global-bin. Regenerate and reinstall the registration with resolveWorkflowDesignerMcpLaunchDescriptor rather than editing command/args to an unrecognised program, then rerun Doctor from the same environment the client uses.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "host-integration"
      ],
      "topicId": "host-integration"
    },
  {
      "code": "DESIGNER_MCP_DOCTOR_VERSION_MISMATCH",
      "cause": "The launched server's initialize serverInfo.version differs from the packageVersion recorded in the trusted registration. In-session Doctor also fails this check when the installed package manifest version or bwd_version_status advertised package version differs from the package's generated version constant.",
      "whatToChange": "Install one coherent MCP package version, regenerate the client registration from that package, and replace the reviewed config entry so its packageVersion and launch target refer to that same installation. Do not retain a registration generated by a different package release or mix manifest, generated constant, and advertised versions.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "host-integration"
      ],
      "topicId": "host-integration"
    },
  {
      "code": "DESIGNER_MCP_DOCTOR_PROTOCOL_NEGOTIATION_FAILED",
      "cause": "The executable was launched and probed, but initialize did not return a result that admits the required MCP protocol; in-session Doctor emits the same code when the transport reports a negotiated protocol different from WORKFLOW_DESIGNER_MCP_PROTOCOL_VERSION.",
      "whatToChange": "Replace or re-register the server with the Workflow Designer MCP package that supports the registration's WORKFLOW_DESIGNER_MCP_PROTOCOL_VERSION, and ensure the client actually launches that generated descriptor. Do not force a protocol literal in the config; client and server must negotiate one of the server's implemented protocol versions.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "host-integration"
      ],
      "topicId": "host-integration"
    },
  {
      "code": "DESIGNER_MCP_DOCTOR_WORKSPACE_INACCESSIBLE",
      "cause": "The effective working directory (launch.cwd when declared, otherwise the requested workspacePath; process.cwd() in an in-session check) is not an existing directory that the process can both read and traverse.",
      "whatToChange": "Set launch.cwd/workspacePath to an existing directory and grant the MCP process read and execute/traverse permission on it and its path components. Regenerate the registration if cwd changes, reinstall its exact entry, and run Doctor in that accessible workspace.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "host-integration"
      ],
      "topicId": "host-integration"
    },
  {
      "code": "DESIGNER_MCP_DOCTOR_BASELINE_CALL_FAILED",
      "cause": "After successful process startup and protocol initialization, the server did not return both acceptable bwd_doctor and bwd_version_status envelopes: Doctor requires the fixed ordered check set with no measured failures and a version-status server packageVersion matching the registration. In-session Doctor also uses this code when its baseline status handler reports failure.",
      "whatToChange": "First install and register the exact package version named by the registration, then rerun Doctor. If that exact package still returns malformed/missing envelopes, an unexpected check set, a measured Doctor failure, or a failing in-session status handler, no config edit or blind retry is valid: replace it with a healthy matching package or fix the server implementation that produces bwd_doctor/bwd_version_status.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "host-integration"
      ],
      "topicId": "host-integration"
    },
  {
      "code": "DESIGNER_MCP_DOCTOR_UNCLEAN_SHUTDOWN",
      "cause": "The out-of-session probe reached shutdown, closed the child's stdin, and the child did not exit successfully. Doctor does not emit this code when shutdown was never attempted; that case is explicitly could-not-measure.",
      "whatToChange": "Confirm the registration launches the exact matching package-owned server without a wrapper that ignores stdin closure. If the exact server still fails to exit successfully after stdin closes, no config edit or retry can make that implementation healthy: replace it with a healthy matching package or fix its stdio shutdown/exit behavior.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "host-integration"
      ],
      "topicId": "host-integration"
    },
  {
      "code": "DESIGNER_PROFILE_ACCESSOR_VALUE",
      "cause": "The reported profile property or array entry is an accessor descriptor (a getter/setter) instead of stored data, or a previously enumerated snapshot property disappeared before its descriptor was captured. Validation deliberately does not invoke accessors.",
      "whatToChange": "Evaluate the value outside the profile and rebuild the candidate with stable own enumerable data properties and dense data-array entries. Retrying the same accessor/proxy-backed object is not a correction because the boundary will refuse it again.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "customization"
      ],
      "topicId": "customization"
    },
  {
      "code": "DESIGNER_PROFILE_NON_PLAIN_VALUE",
      "cause": "A value expected to be a record or array has an unsupported prototype: records must have Object.prototype or a null prototype, and arrays must have Array.prototype. Class instances and other exotic containers therefore fail ordinary-data admission.",
      "whatToChange": "Materialize the value as a plain object/null-prototype record or ordinary array containing only profile data. Do not pass class instances, typed collections, dates, or custom-prototype arrays into the profile.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "customization"
      ],
      "topicId": "customization"
    },
  {
      "code": "DESIGNER_PROFILE_NON_JSON_VALUE",
      "cause": "The value cannot be represented as canonical inert JSON. Producers use this code for undefined/function/symbol/bigint values, non-finite numbers, symbol keys, non-enumerable fields, and sparse, named, or non-canonically indexed array entries.",
      "whatToChange": "Replace the reported value with null, a boolean, a finite number, a string, a dense ordinary array, or an ordinary string-keyed record. Remove symbol/non-enumerable/named array properties and fill or remove array holes before retrying.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "customization"
      ],
      "topicId": "customization"
    },
  {
      "code": "DESIGNER_PROFILE_CYCLIC_VALUE",
      "cause": "While recursively capturing the profile, an object or array refers to itself or to an ancestor still on the active traversal path. Reusing an object in separate non-recursive branches is allowed; an active reference cycle is not.",
      "whatToChange": "Break every back-reference in the reported branch and express the data as an acyclic JSON tree. If two branches need the same content, duplicate the inert data rather than linking the objects.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "customization"
      ],
      "topicId": "customization"
    },
  {
      "code": "DESIGNER_PROFILE_DEPTH_LIMIT_EXCEEDED",
      "cause": "Profile capture or YAML preflight found nesting deeper than DESIGNER_PROFILE_LIMITS.maxDepth, currently 32. The limit is checked before fully traversing the over-deep branch.",
      "whatToChange": "Flatten or split the generic JSON at the reported path so no profile branch exceeds 32 nested levels. Retrying unchanged input cannot pass this fixed limit.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "customization"
      ],
      "topicId": "customization"
    },
  {
      "code": "DESIGNER_PROFILE_ITEM_LIMIT_EXCEEDED",
      "cause": "The candidate exceeds the fixed general decoded-item/key budget: capture counts at most 50,000 profile values, ordinary open-data records are bounded to 50,000 keys, and YAML preflight enforces the corresponding decoded-item bound. This is distinct from the smaller named catalogue limits.",
      "whatToChange": "Remove or split data at the reported path until both each ordinary record and the captured profile stay within 50,000 decoded items/keys. Use external host storage for bulk data that is not profile policy; retrying the unchanged oversized value cannot succeed.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "customization"
      ],
      "topicId": "customization"
    },
  {
      "code": "DESIGNER_PROFILE_STRING_LIMIT_EXCEEDED",
      "cause": "A profile string, record key, theme ID/parent candidate, or YAML scalar is longer than the fixed 16,384-code-unit profile string limit at the reported path or source offset.",
      "whatToChange": "Shorten the exact key or value to at most 16,384 JavaScript string code units while preserving its required non-empty/valid-Unicode grammar. The compiler does not truncate author input, so an unchanged retry is invalid.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "customization"
      ],
      "topicId": "customization"
    },
  {
      "code": "DESIGNER_PROFILE_COLLECTION_LIMIT_EXCEEDED",
      "cause": "A named profile catalogue exceeds its dedicated entry cap. Current limits are 64 custom themes, 256 shapes, 2,048 node rules, and 2,048 connectivity rules; these are checked separately from the general decoded-item budget.",
      "whatToChange": "Reduce the catalogue named by the diagnostic path to its implemented maximum: themes <= 64, shapes <= 256, nodeRules <= 2,048, or connectivityRules <= 2,048. Retrying the same oversized catalogue cannot pass.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "customization"
      ],
      "topicId": "customization"
    },
  {
      "code": "DESIGNER_PROFILE_REFLECTION_FAILED",
      "cause": "A JavaScript reflection operation needed to inspect the profile—Array.isArray, Object.getPrototypeOf, Reflect.ownKeys, or Object.getOwnPropertyDescriptor—threw. This normally means a Proxy or other hostile/revoked object prevented safe descriptor-only inspection.",
      "whatToChange": "Copy the candidate into stable plain records and arrays whose reflection operations do not throw, then submit that detached data. There is no valid unchanged retry: the compiler intentionally refuses to partially read an uninspectable object.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "customization"
      ],
      "topicId": "customization"
    },
  {
      "code": "DESIGNER_PROFILE_SHAPE_GEOMETRY_UNSUPPORTED",
      "cause": "A shape's geometry value is not one of the ten v1 geometry kinds accepted by geometryKind.",
      "whatToChange": "Set the reported geometry to exactly one of rectangle, square, triangle-up, triangle-right, triangle-down, triangle-left, diamond, ellipse, circle, or hexagon.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "customization"
      ],
      "topicId": "customization"
    },
  {
      "code": "DESIGNER_PROFILE_SHAPE_BOUNDS_CONTRADICTORY",
      "cause": "For a resizable shape, minWidth is greater than maxWidth or minHeight is greater than maxHeight. An initial size outside otherwise ordered bounds is a different DESIGNER_PROFILE_INVALID_INPUT condition.",
      "whatToChange": "At the reported sizing record, lower the minimum or raise/remove the maximum so minWidth <= maxWidth and minHeight <= maxHeight, then also keep initialWidth and initialHeight inside every retained bound.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "customization"
      ],
      "topicId": "customization"
    },
  {
      "code": "DESIGNER_PROFILE_STYLE_PROPERTY_UNSUPPORTED",
      "cause": "A key inside a declared theme style region is not in the closed portable DESIGNER_THEME_STYLE_PROPERTIES vocabulary. A globally valid property that the selected region does not project is accepted and instead produces DESIGNER_THEME_STYLE_NOT_PROJECTED.",
      "whatToChange": "Remove the reported property or rename it to an exact published DESIGNER_THEME_STYLE_PROPERTIES key, and give it a value in that property's implemented numeric, enum, paint, font, or dash-array domain. If the key is published but unsuitable for the region, move it to a region that honors it rather than inventing a property name.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "customization"
      ],
      "topicId": "customization"
    },
  {
      "code": "DESIGNER_PROFILE_THEME_UNSUPPORTED",
      "cause": "At activeThemeId, the selected ID is neither the built-in light/dark ID nor a declared custom theme; at a themes declaration path, a custom declaration is trying to shadow the reserved light or dark ID. The built-in-only assertion API also uses this code for any ID other than light or dark.",
      "whatToChange": "Follow the path: set activeThemeId to light, dark, or an existing custom theme key; or rename a custom theme whose key is light/dark and update its references. When calling the built-in-only resolver, pass only light or dark.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "customization"
      ],
      "topicId": "customization"
    },
  {
      "code": "DESIGNER_PROFILE_THEME_PARENT_MISSING",
      "cause": "Following a custom theme's parentId reaches an ID that is neither light/dark nor a key in the custom theme catalogue. The diagnostic's inheritancePath records the chain through the missing terminal ID.",
      "whatToChange": "Change the reported parentId to light, dark, or an existing custom theme ID, or declare the intended parent under that exact ID. Ensure the repaired chain ultimately terminates at light or dark.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "customization"
      ],
      "topicId": "customization"
    },
  {
      "code": "DESIGNER_PROFILE_THEME_PARENT_MULTIPLE",
      "cause": "A custom theme's parentId was supplied as an array containing more than one validated parent candidate. Theme inheritance is single-parent; parentId is not a parent list.",
      "whatToChange": "Replace the parentId array with exactly one non-empty valid-Unicode string naming light, dark, or one declared custom theme. Do not retry with a one-element array—the implemented contract requires the scalar string itself.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "customization"
      ],
      "topicId": "customization"
    },
  {
      "code": "DESIGNER_PROFILE_THEME_INHERITANCE_CYCLE",
      "cause": "The single-parent walk revisits a custom theme already in the active inheritance chain, including a theme that names itself, so the chain cannot terminate at light or dark. involvedThemeIds and inheritancePath identify the loop.",
      "whatToChange": "Change at least one parentId in the reported loop so the chain leaves the cycle and eventually reaches light or dark. Retrying the unchanged declarations cannot resolve the deterministic cycle.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "customization"
      ],
      "topicId": "customization"
    },
  {
      "code": "DESIGNER_THEME_STYLE_NOT_PROJECTED",
      "cause": "A legal declaration has no current rendered effect. The producer warns once for any authored minimap, controls, diagnosticWarning, or diagnosticConflict region (even an empty record), and warns per property when canvasGrid, selection, focus, or connectionMarker contains a published property outside that region's honored set. It diagnoses declarations in inactive themes and overridden ancestors too; the compiled profile remains usable.",
      "whatToChange": "Inspect safeDetails.region, optional safeDetails.property, and reason. Remove the inert declaration or move the intended style to a projecting region/property combination: canvasGrid honors color/borderWidth/opacity; selection and focus honor borderColor/borderStyle/borderWidth/opacity; connectionMarker honors color/strokeColor/strokeWidth/opacity. No unchanged retry or authored value can make a named non-projecting region render—the product must first add that surface/projector if that exact effect is required.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "customization"
      ],
      "topicId": "customization"
    },
  {
      "code": "DESIGNER_PROFILE_PORTABLE_FIELD_FORBIDDEN",
      "cause": "A profile being exported or prepared for import contains a non-array object field whose punctuation-insensitive name matches a runtime-only field such as callback, component, css, function, hostClass, hostCode, html, markup, module, rawCss, rawHtml, rawMarkup, script, or stylesheet. Direct identifier keys in the root shapes, themes, and tokens registries are exempt, but values below them are still checked.",
      "whatToChange": "Use the diagnostic path to remove the runtime-only field from the portable profile and keep that host behavior outside the profile. Do not merely respell the field with punctuation or case changes, because the portability check normalizes those differences.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "import-export"
      ],
      "topicId": "import-export"
    },
  {
      "code": "DESIGNER_PROFILE_YAML_MALFORMED",
      "cause": "The import is not a readable Uint8Array containing exactly one valid UTF-8 YAML 1.2 document, or parsing found a syntax error or warning, an unsupported explicit YAML version, a duplicate mapping key, a non-string mapping key, or another value that cannot be converted to the profile's inert JSON form.",
      "whatToChange": "Supply exactly one UTF-8 YAML 1.2 document in a real Uint8Array. Correct the location identified by the diagnostic path and, when present, safeDetails.parserCode and its offsets; remove duplicate keys, use string mapping keys, and resolve every parser error or warning before preparing the import again.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "import-export"
      ],
      "topicId": "import-export"
    },
  {
      "code": "DESIGNER_PROFILE_YAML_ALIAS_FORBIDDEN",
      "cause": "The parsed YAML tree contains an alias or declares an anchor. Profile imports deliberately disable YAML reference reuse even when the referenced values would otherwise be valid.",
      "whatToChange": "Remove every &anchor and *alias at the reported paths and write each referenced value out in full, then prepare a new import preview.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "import-export"
      ],
      "topicId": "import-export"
    },
  {
      "code": "DESIGNER_PROFILE_YAML_TAG_FORBIDDEN",
      "cause": "A YAML node has an explicit tag outside the admitted YAML core tags for null, boolean, integer, float, string, map, and sequence.",
      "whatToChange": "Remove the custom tag at the reported path and represent the value with an ordinary YAML core scalar, mapping, or sequence; custom constructors and application-specific tagged values are not accepted.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "import-export"
      ],
      "topicId": "import-export"
    },
  {
      "code": "DESIGNER_PROFILE_YAML_SIZE_LIMIT_EXCEEDED",
      "cause": "Imported YAML is larger than DESIGNER_PROFILE_LIMITS.maxYamlBytes (2 MiB), or exporting the compiled profile would produce canonical UTF-8 YAML beyond that same fixed limit.",
      "whatToChange": "Reduce the profile's serialized content until its canonical UTF-8 YAML is at most 2 MiB, then prepare or export it again. The limit is a fixed contract, not a per-request setting.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "import-export"
      ],
      "topicId": "import-export"
    },
  {
      "code": "DESIGNER_PROFILE_IMPORT_PREVIEW_INVALID",
      "cause": "activateDesignerProfileImport received an object that is not the exact preview object issued by a successful prepareDesignerProfileYamlImport call in this loaded module. A reconstructed, copied, forged, or modified-looking object has no issuance identity even if its fields match.",
      "whatToChange": "Call prepareDesignerProfileYamlImport again, require an ok result, and pass result.preview unchanged and by identity directly to activateDesignerProfileImport. Do not serialize, clone, or rebuild the preview.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "import-export"
      ],
      "topicId": "import-export"
    },
  {
      "code": "DESIGNER_PROTOCOL_VERSION_UNSUPPORTED",
      "cause": "Profile compilation found a host registration whose registration.protocolVersion or adapter.protocolVersion is not exactly DESIGNER_COMPILER_PROTOCOL_VERSION. Each mismatched registration produces a compatibility diagnostic naming its input index, host, route, adapter, and both observed versions.",
      "whatToChange": "Change both the host registration's protocolVersion and its adapter.protocolVersion to the exported DESIGNER_COMPILER_PROTOCOL_VERSION, or use an adapter/host package built for that version. Do not add a fallback or continue with the incompatible registration; compilation intentionally reports it as unsupported.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "host-integration"
      ],
      "topicId": "host-integration"
    },
  {
      "code": "DESIGNER_RELEASE_COHORT_INCOMPATIBLE",
      "cause": "The extension's actual bundled component version, protocol version, or BOM hash differs byte-for-byte from the generated expected release cohort. Missing/non-string values are treated as mismatches, and every mismatched component/protocol plus the BOM hash receives its own diagnostic.",
      "whatToChange": "Use safeDetails.component or safeDetails.protocol and the expected/actual values to replace the mixed artifact with one coherent generated release cohort: align every package and protocol to the expected exact versions and regenerate/rebuild the BOM when producing a release. At runtime, reinstall the matching extension/package set; do not select a semver fallback, download a substitute dynamically, or suppress the fail-closed gate.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "host-integration"
      ],
      "topicId": "host-integration"
    },
  {
      "code": "DESIGNER_HOST_REGISTRATION_INVALID",
      "cause": "register received a malformed registration snapshot, or activate received a malformed activation. Registrations require own data properties, non-empty host/route/adapter and action text, safe-integer protocol versions, a handshake function, dense unique capability/action arrays capped at 128, and callable action handlers; activations require non-empty hostId, routeId, adapterId and a safe-integer protocolVersion. Accessors or reflection failures are rejected rather than invoked.",
      "whatToChange": "Pass ordinary own data properties with non-empty hostId, routeId, and adapter.id; safe-integer registration/adapter protocol versions; a handshake function; at most HOST_REGISTRATION_MAX_CAPABILITIES unique non-empty capabilities; and at most HOST_REGISTRATION_MAX_BUSINESS_ACTIONS actions with unique non-empty ids, labels, required capabilities, and handler functions. For activation, supply the four required well-typed identity fields instead of retrying the malformed value.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "host-integration"
      ],
      "topicId": "host-integration"
    },
  {
      "code": "DESIGNER_HOST_REGISTRATION_MISSING",
      "cause": "activate found no stored registration for the exact activation.hostId and activation.routeId pair. Registry construction installs no globals or routes, and a disposed owned registration is removed.",
      "whatToChange": "Register one valid owner for the exact hostId and routeId before activation and retain its OwnedHostRegistration instead of disposing it. If the desired owner uses a different host or route, change the activation to that exact registered pair; the registry does not infer or fall back to another route.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "host-integration"
      ],
      "topicId": "host-integration"
    },
  {
      "code": "DESIGNER_HOST_REGISTRATION_DUPLICATE",
      "cause": "A second registration claimed an existing hostId/routeId pair. The registry marks the original registration conflicted, revokes its leases and pending activations, rejects the second registration, and keeps activation of that pair closed while the conflicted original remains stored.",
      "whatToChange": "Dispose the original conflicted OwnedHostRegistration, choose the single intended owner, and register that owner once for the hostId/routeId pair before activating it. Renaming an adapter does not resolve duplicate route ownership; remove the duplicate route claim.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "host-integration"
      ],
      "topicId": "host-integration"
    },
  {
      "code": "DESIGNER_HOST_REGISTRATION_PROTOCOL_INCOMPATIBLE",
      "cause": "Activation found the route, but the registration protocol, adapter protocol, or requested activation protocol is not HOST_REGISTRATION_PROTOCOL_VERSION, or activation.adapterId does not exactly equal the registered adapter id. The handshake is not called in this state.",
      "whatToChange": "Use a registration and adapter built for HOST_REGISTRATION_PROTOCOL_VERSION, and activate with that same version and the exact registered adapter.id. Replace the incompatible adapter/registration rather than retrying; no handshake can override these identity checks.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "host-integration"
      ],
      "topicId": "host-integration"
    },
  {
      "code": "DESIGNER_HOST_REGISTRATION_HANDSHAKE_FAILED",
      "cause": "The selected adapter's handshake threw/rejected, or its fulfilled value did not acknowledge the exact requested hostId, routeId, adapterId, and HOST_REGISTRATION_PROTOCOL_VERSION as own data values.",
      "whatToChange": "Fix the registered adapter handshake to fulfill with an acknowledgement containing the exact request hostId, routeId, adapterId, and protocolVersion, and fix the underlying transport error if it rejects. Do not grant authority from a partial, cross-route, cross-host, cross-adapter, or cross-version acknowledgement.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "host-integration"
      ],
      "topicId": "host-integration"
    },
  {
      "code": "DESIGNER_HOST_REGISTRATION_INACTIVE",
      "cause": "The registry was already disposed when register/activate was called, or the selected registration lost ownership while its handshake was pending because its handle or registry was disposed, it became conflicted, or it was replaced/removed. The same stale state is checked again after handshake fulfillment before any lease is granted.",
      "whatToChange": "Do not reuse a disposed registry or registration handle. Create/retain a live registry, register exactly one current owner, wait for activation to finish without disposing or replacing that owner, and use only the returned lease while lease.isActive() remains true. A pending activation cancelled by disposal/conflict cannot be resumed; start a new activation against the fresh live registration.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "host-integration"
      ],
      "topicId": "host-integration"
    },
  {
      "code": "DESIGNER_WORKFLOW_DEPTH_LIMIT_EXCEEDED",
      "cause": "Workflow admission found either a workflow/sub-workflow frame or a recognized routing payload nested deeper than DESIGNER_PROFILE_LIMITS.maxDepth (32). The same code is also emitted when an inline next payload points its routes field back to itself, creating a recursive payload.",
      "whatToChange": "Flatten the subWorkflows or recognized routing structure at the reported sourcePath so its nesting stays at or below 32, and replace any self-referential next.routes value with an acyclic plain-data route map. Retrying the unchanged workflow cannot pass this fixed admission limit.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "node-rules"
      ],
      "topicId": "node-rules"
    },
  {
      "code": "DESIGNER_WORKFLOW_ITEM_LIMIT_EXCEEDED",
      "cause": "Workflow admission counted more than DESIGNER_PROFILE_LIMITS.maxItems (50,000) decoded items across the workflow root, steps, sub-workflows, and the keys and values inspected in recognized routing payloads.",
      "whatToChange": "Reduce the number of steps and sub-workflows and/or remove excess entries from route maps, conditions, cases, and other recognized routing payloads until the aggregate admitted item count is at most 50,000. Use the diagnostic sourcePath to identify the collection or routing value that crossed the budget; retrying unchanged input cannot pass it.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "node-rules"
      ],
      "topicId": "node-rules"
    },
  {
      "code": "DESIGNER_WORKFLOW_STRING_LIMIT_EXCEEDED",
      "cause": "A string admitted from workflow header or step fields, or a string/key reached while traversing a recognized routing payload, is longer than DESIGNER_PROFILE_LIMITS.maxStringLength (16,384 JavaScript string code units).",
      "whatToChange": "Shorten the string or routing key at the reported sourcePath to no more than 16,384 code units. This applies to admitted workflow identity/header fields, step identity/name/type/displayType/provider/next text, and traversed routing text; retrying the same value is not a correction.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "node-rules"
      ],
      "topicId": "node-rules"
    },
  {
      "code": "DESIGNER_WORKFLOW_ROUTING_REFLECTION_FAILED",
      "cause": "The connection information in the workflow could not be examined, so no connections were derived from it.",
      "whatToChange": "Replace the value at the reported source path with an ordinary inspectable data value; remove proxies or objects whose prototype/property-descriptor inspection throws. Recompile rather than retrying the unchanged object.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "DESIGNER_WORKFLOW_ROUTING_INHERITED_VALUE",
      "cause": "Connection details were inherited rather than stated directly, which is not supported; state them on the step itself.",
      "whatToChange": "Move the reported routing member onto the step or routing object as its own data property; do not supply next/branch targets through a prototype.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "DESIGNER_WORKFLOW_ROUTING_ACCESSOR_VALUE",
      "cause": "A connection value computes itself on read; connections must be plain stored values.",
      "whatToChange": "Replace the getter/setter at the reported routing path with a stored own data property containing the route value.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "DESIGNER_WORKFLOW_ROUTING_REPEATED_OBJECT",
      "cause": "The same piece of connection data is reused in two places; give each step its own copy.",
      "whatToChange": "Create a separate routing record/array for each same-role location instead of reusing one object identity in multiple places; preserve equivalent scalar values if desired.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "DESIGNER_NODE_RULE_FIELD_UNSUPPORTED",
      "cause": "An applicable simple node rule contains a matcher key outside the seven published fields id, key, type, displayType, provider, next, and rootStep. Unsupported matcher members are retained, but do not become valid predicates; when the rule's valid predicates match, the invalid applicable rule resolves the node to unknown.",
      "whatToChange": "Remove the unsupported matcher member or rename it to the intended published matcher field. If classification genuinely needs data outside those seven fields, replace the simple matcher/result branch with the implemented JSONata classifier branch and return a valid classification object.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "node-rules"
      ],
      "topicId": "node-rules"
    },
  {
      "code": "DESIGNER_NODE_RULE_MATCHER_INVALID",
      "cause": "A published simple-matcher field was given an array or record instead of an exact JSON scalar. Only null, boolean, string, or finite number values are normalized as exact predicates; an otherwise applicable rule with a retained non-scalar predicate falls back to unknown.",
      "whatToChange": "Replace the array or record at the reported matcher path with the exact null, boolean, string, or finite number value the workflow field must equal. If structural inspection is required, use the JSONata classifier branch rather than a simple matcher.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "node-rules"
      ],
      "topicId": "node-rules"
    },
  {
      "code": "DESIGNER_NODE_RULE_MULTI_MATCH",
      "cause": "At least two enabled, valid node rules matched the same step. The compiler still chooses the first rule after sorting by priority descending, specificity descending, declaration index ascending, then rule id ascending, and reports every matched rule plus the winner.",
      "whatToChange": "If the overlap is unintended, make the matchers mutually exclusive or disable/remove the extra rule so only one rule matches that step. Merely lowering a rule's priority changes the winner but does not remove this diagnostic because both rules still match. If the overlap is intentional, no correction is required; use safeDetails.winner and safeDetails.matches to verify the deterministic result.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "node-rules"
      ],
      "topicId": "node-rules"
    },
  {
      "code": "DESIGNER_NODE_CLASSIFICATION_LIMIT_EXCEEDED",
      "cause": "The complete compilation exceeded one of the aggregate node-classification budgets reported in safeDetails.limit: operations (65,536), allocations (65,536), or diagnostic-details references (16,384). Snapshot capture, rule preparation/evaluation, matching, traces, and multi-match/invalid-rule details all consume these shared budgets.",
      "whatToChange": "Use safeDetails.limit to target the reduction: reduce workflow steps and enabled node rules for operations, simplify or shrink nested rule-input snapshot data and the step-by-rule result set for allocations, and eliminate overlapping or invalid applicable rules for diagnostic-details. The maximum is fixed in safeDetails.maximum, so an unchanged retry is not a correction.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "node-rules"
      ],
      "topicId": "node-rules"
    },
  {
      "code": "DESIGNER_NODE_TRACE_TARGET_NOT_FOUND",
      "cause": "bwd_trace_node_rule could not find a compiled scene node whose workflowPath exactly equals the requested path and whose id exactly equals the requested stepIdentity.",
      "whatToChange": "Change the trace query to the exact workflowPath and node id present in the current compiled scene, preserving case and every path segment. If the workflow changed, obtain coordinates from the newly compiled scene before querying again; retrying an unchanged missing coordinate has no effect.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "node-rules"
      ],
      "topicId": "node-rules"
    },
  {
      "code": "DESIGNER_RULE_INPUT_REFLECTION_FAILED",
      "cause": "While constructing the immutable RuleInputSnapshot, reflection of a workflow or step field failed because an operation such as prototype, descriptor, array, or enumerable-key inspection threw (for example, from a revoked or throwing Proxy). Classification cannot safely inspect a partial snapshot and uses the unknown fallback.",
      "whatToChange": "Replace the failing workflow/step value identified by sourcePath and safeDetails.field with inert plain records/arrays and ordinary own enumerable data properties whose reflection traps cannot throw. Recreate revoked proxies or remove the proxy/exotic wrapper before compiling; retrying the same throwing object is not valid.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "node-rules"
      ],
      "topicId": "node-rules"
    },
  {
      "code": "DESIGNER_JSONATA_SYNTAX_INVALID",
      "cause": "The isolated evaluator's pinned JSONata parser threw while compiling the rule's expression, so that rule could not be evaluated and the applicable failure used the unknown fallback.",
      "whatToChange": "Correct the JSONata syntax at the reported nodeRules classifier expression path so the pinned parser accepts it. Validate delimiters, operators, literals, paths, and function-call syntax; an unchanged retry cannot turn a parser error into a valid expression.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "node-rules"
      ],
      "topicId": "node-rules"
    },
  {
      "code": "DESIGNER_JSONATA_FUNCTION_UNSUPPORTED",
      "cause": "The parsed JSONata AST uses executable features outside the evaluator's closed subset: for example a non-allowlisted or indirect/free-variable function, lambda, partial application, transform, tuple/focus/index stage, unsupported pipeline application, an alias that shadows or calls a built-in, or toMillis/fromMillis with anything other than one direct argument.",
      "whatToChange": "Rewrite the expression to use only the direct built-in calls and supported path/operator subset documented by the node-rules topic. Remove lambdas, partials, transforms, tuple/focus/index stages, free/indirect function calls and built-in aliases; call toMillis or fromMillis directly with exactly one argument and do not invoke them through a pipeline.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "node-rules"
      ],
      "topicId": "node-rules"
    },
  {
      "code": "DESIGNER_JSONATA_OUTPUT_INVALID",
      "cause": "A JSONata rule either threw a non-memory evaluation error or returned a value that is not null and not an admitted classification object. An admitted match must be a plain record containing shapeId and only shapeId, contentKey, styleKey, connectivityKey, and semanticRole as non-empty valid-Unicode strings of at most 16,384 code units; shapeId must also name a declared profile shape. Missing evaluator outcomes are likewise treated as invalid output unless the response was explicitly output-truncated.",
      "whatToChange": "Fix the expression so it completes without throwing and returns null for no match or a plain object with a declared shapeId and only the five published string fields. Remove arrays, unknown keys, non-string/empty/overlong/invalid-Unicode values, and undeclared shape ids. A blank contentKey is ignored rather than selected, so return a nonblank contentKey when content is intended.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "node-rules"
      ],
      "topicId": "node-rules"
    },
  {
      "code": "DESIGNER_JSONATA_OUTPUT_LIMIT_EXCEEDED",
      "cause": "Either one expression result serialized above the evaluator's 256 KiB output ceiling or the aggregate worker response for all step/rule evaluations could not fit within that same ceiling; outcomes replaced or omitted during bounding receive this code and use the unknown fallback.",
      "whatToChange": "Return only null or the small five-field classification object instead of large arrays/records, and reduce the number of JSONata rule evaluations if their aggregate response still exceeds 256 KiB (for example by removing or converting suitable JSONata rules to simple matchers). The ceiling is fixed, so retrying the same batch and outputs is not a correction.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "node-rules"
      ],
      "topicId": "node-rules"
    },
  {
      "code": "DESIGNER_JSONATA_TIMEOUT",
      "cause": "The complete isolated JSONata evaluation batch did not finish before its graph-selected fixed deadline: T1 is 250 ms, T2 is 1,000 ms, and T3 is 5,000 ms. The evaluator terminates and reaps the worker and marks every rule in that batch with the timeout fallback.",
      "whatToChange": "Simplify or remove expensive expressions (especially unbounded regex, sequence, mapping, sorting, or repeated work) and reduce the number of step-by-JSONata-rule evaluations so the whole batch completes within its selected tier. The tier is selected from workflow node, route, and depth metrics; retrying unchanged work is not a supported correction.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "node-rules"
      ],
      "topicId": "node-rules"
    },
  {
      "code": "DESIGNER_JSONATA_MEMORY_LIMIT_EXCEEDED",
      "cause": "The isolated evaluator hit its memory boundary: the worker reported an out-of-memory condition, exited with a recognized worker-memory error, or an evaluation raised a recognized heap/allocation/oversized-sequence or range error. The worker is terminated and all rules in the batch use the unknown fallback.",
      "whatToChange": "Rewrite expressions to bound ranges, arrays, sequences, maps, sorts, regex expansion, and intermediate values, and reduce the number or size of JSONata evaluations. The worker limits are fixed at 48 MiB old generation plus 16 MiB young generation (reported as 64 MiB total); retrying identical work is not a valid correction.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "node-rules"
      ],
      "topicId": "node-rules"
    },
  {
      "code": "DESIGNER_JSONATA_RUNTIME_UNAVAILABLE",
      "cause": "The JSONata worker runtime could not be used: no Node runtime was present, worker_threads or the jsonata module failed to load, worker initialization/communication failed or exited unexpectedly, or Core caught an evaluator failure before outcomes were available. The browser-host path deliberately has no Node worker runtime.",
      "whatToChange": "There is no node-rule/profile edit that repairs this code. Run JSONata classification in a supported Node host with worker_threads and the packaged jsonata dependency available and allow the worker to initialize and remain alive; otherwise remove/replace JSONata rules with simple matchers. Retrying in the same unsupported or broken host is not a supported correction.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "node-rules"
      ],
      "topicId": "node-rules"
    },
  {
      "code": "DESIGNER_JSONATA_RULE_LIMIT_EXCEEDED",
      "cause": "The profile declares more than DESIGNER_PROFILE_LIMITS.maxJsonataRules (256) node rules using the classifier branch. Validation counts JSONata declarations regardless of their enabled value.",
      "whatToChange": "Reduce the number of classifier-based node-rule declarations to at most 256 by removing or merging rules or converting exact field comparisons to simple matcher/result rules. Setting excess JSONata rules to enabled: false does not lower this validation count.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "node-rules"
      ],
      "topicId": "node-rules"
    },
  {
      "code": "DESIGNER_JSONATA_EXPRESSION_LIMIT_EXCEEDED",
      "cause": "One JSONata classifier expression is larger than DESIGNER_PROFILE_LIMITS.maxExpressionBytes (16 KiB) when measured as valid-Unicode UTF-8 source bytes.",
      "whatToChange": "Shorten the expression at the reported classifier.expression path to at most 16 KiB of UTF-8 source, for example by removing repeated clauses or replacing the rule with a simpler matcher where exact predicates suffice. The limit is bytes, not JavaScript character count, and disabling the rule does not bypass validation.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "node-rules"
      ],
      "topicId": "node-rules"
    },
  {
      "code": "DESIGNER_JSONATA_TOTAL_SOURCE_LIMIT_EXCEEDED",
      "cause": "The UTF-8 byte lengths of all JSONata classifier expressions in nodeRules exceed DESIGNER_PROFILE_LIMITS.maxTotalExpressionBytes (256 KiB). Validation adds every JSONata declaration's source, including disabled rules.",
      "whatToChange": "Reduce the combined JSONata expression source to at most 256 KiB by removing or shortening expressions or converting exact comparisons to simple matcher/result rules. Disabling declarations does not reduce the aggregate validation total, and retrying unchanged source cannot pass.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "node-rules"
      ],
      "topicId": "node-rules"
    },
  {
      "code": "DESIGNER_CONNECTIVITY_RULE_MULTI_MATCH",
      "cause": "Several connection rules matched the same link; a fixed precedence order picked one winner.",
      "whatToChange": "Change the matching enabled rules so only one wins for that endpoint pair: give the intended rule a distinct higher priority and/or make selectors differ in sourceShapeId/targetShapeId endpoint specificity. The declaration-index/id tie-break is deterministic but does not clear the warning.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "DESIGNER_CONNECTIVITY_LIMIT_EXCEEDED",
      "cause": "Working out how connections should look hit a fixed work limit, so some were left at defaults.",
      "whatToChange": "Reduce the number of routes or enabled connectivity rules, simplify selector matches, or request fewer connection traces so aggregate work/trace allocations remain under the reported maximum. Retrying the same scene/profile cannot succeed.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "DESIGNER_CONNECTIVITY_TRACE_TARGET_NOT_FOUND",
      "cause": "The connection you asked to trace rules for is not present in the drawn workflow.",
      "whatToChange": "Use the exact workflowPath, source step identity, and target step identity of a route present in the compiled renderer scene; if the route should exist, first correct the workflow route that omitted it.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "ROUTING_READER_UNKNOWN",
      "cause": "The workflow asks to read its connections in a style the designer does not know; a general style was used.",
      "whatToChange": "Set routingReaderId to one of the registered/built-in reader ids, or register the requested custom reader. Leaving the unknown id uses generic built-in fallback routing and keeps the diagnostic.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "ROUTING_READER_AMBIGUOUS",
      "cause": "The workflow mixes evidence for several connection styles, so none could be chosen confidently.",
      "whatToChange": "Choose an explicit routingReaderId for this workflow, or rewrite its steps so only one built-in routing dialect has evidence.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "ROUTING_SYNTAX_MIXED",
      "cause": "A single step describes where it goes next in two different styles at once; pick one.",
      "whatToChange": "On the reported step, retain only one routing dialect’s branch/next fields; remove the competing dialect fields rather than asking automatic detection to guess.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "ROUTING_SHAPE_UNSUPPORTED",
      "cause": "A step describes where it goes next in a form the designer cannot read, so its outgoing link was skipped.",
      "whatToChange": "Rewrite the reported step’s outgoing routing field into the selected reader’s supported nonblank target/branch shape; the malformed outgoing route is skipped and retrying unchanged input is not useful.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "ROUTE_TARGET_MISSING",
      "cause": "A connection points at a step that does not exist in the same workflow; fix or remove it.",
      "whatToChange": "Change the route target to an existing step identity in the same workflow scope, or remove the route declaration. Cross-workflow target lookup is not supported.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "DESIGNER_MODEL_DIAGNOSTIC",
      "cause": "A problem was reported from deeper in the drawing pipeline without a more specific label.",
      "whatToChange": "No code-specific workflow correction is supported by this fallback envelope. Inspect its phase, source path, safe message/details and underlying model diagnostic, then correct that input or update the producer to emit its specific stable code; do not blindly retry unchanged input.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "ACCESSOR_LAYOUT_VALUE",
      "cause": "A placement value computes itself on read; placement input must be plain stored data.",
      "whatToChange": "Replace the getter/setter at the reported layout path with an own stored data property.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "AMBIGUOUS_LAYOUT_PRESENTATION_TARGET",
      "cause": "A remembered step position matches more than one step, so the designer could not tell which to restore.",
      "whatToChange": "Make node identities unique within the workflow, then keep only one remembered presentation entry for the intended workflowPath/nodeId.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "CONTAINMENT_CYCLE",
      "cause": "Groups contain one another in a loop, so the designer cannot decide what sits inside what.",
      "whatToChange": "Break the parentGroupId chain so no group is its own ancestor.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "CROSS_WORKFLOW_LAYOUT_ROUTE",
      "cause": "A connection crosses out of the workflow that declares it; connections must stay inside their own workflow.",
      "whatToChange": "Keep the route, source endpoint, and target endpoint on the route’s declared workflowPath; represent cross-workflow flow outside this layout-route contract.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "CYCLIC_LAYOUT_COMPONENT",
      "cause": "A cluster of steps links back on itself, so placement used a stable fallback arrangement for it.",
      "whatToChange": "Remove or redirect at least one route in the reported node cycle if acyclic layering is required; otherwise accept the documented stable component-order fallback.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "CYCLIC_LAYOUT_VALUE",
      "cause": "Placement input refers back to itself in a loop, which cannot be processed.",
      "whatToChange": "Copy the layout data into an acyclic tree and remove self/back references.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "DISCONNECTED_LAYOUT_WORKFLOW",
      "cause": "A workflow is not reachable from the top-level workflow, so it has no place in the drawing.",
      "whatToChange": "Change workflowPath so it begins with the scene root path and declare the complete parent chain beneath that root.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "DUPLICATE_LAYOUT_GROUP_ID",
      "cause": "Two groups in one workflow claim the same name; group names must be unique.",
      "whatToChange": "Give each group a unique id within its workflowPath.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "DUPLICATE_LAYOUT_NODE_ID",
      "cause": "Two steps in one workflow claim the same name; step names must be unique.",
      "whatToChange": "Give each node a unique id within its workflowPath.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "DUPLICATE_LAYOUT_PRESENTATION_NODE_ID",
      "cause": "Two remembered step positions claim the same step; each step may be remembered only once.",
      "whatToChange": "Keep one presentation.nodes entry for each workflowPath/nodeId pair.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "DUPLICATE_LAYOUT_ROUTE_ID",
      "cause": "Two connections in one workflow claim the same name; connection names must be unique.",
      "whatToChange": "Give each route a unique id within its workflowPath.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "DUPLICATE_LAYOUT_WORKFLOW_ID",
      "cause": "Two workflows occupy the same position in the hierarchy; each workflow needs its own place.",
      "whatToChange": "Give every workflow declaration a unique structured workflowPath.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "EXECUTABLE_LAYOUT_VALUE",
      "cause": "Placement input contains runnable code where only plain data is accepted.",
      "whatToChange": "Remove functions from layout input and provide only plain stored data.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "INVALID_LAYOUT_ENTRY_ID",
      "cause": "The starting step named for a workflow is not written in a usable form.",
      "whatToChange": "Set entryStepIdentity to a non-empty string naming a node in the same workflow.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "INVALID_LAYOUT_GEOMETRY",
      "cause": "A step's width or height is missing, zero, or not a sensible number.",
      "whatToChange": "At the reported path, use finite safely representable coordinates and strictly positive finite safe width/height values; also keep derived extents within Number.MAX_SAFE_INTEGER.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "INVALID_LAYOUT_GROUP",
      "cause": "A group was supplied as something other than a record of properties.",
      "whatToChange": "Replace the reported group with an ordinary record containing its layout fields.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "INVALID_LAYOUT_GROUP_ID",
      "cause": "A group's name is missing, empty, or otherwise not usable as a name.",
      "whatToChange": "Set the group id or parentGroupId at the reported path to a non-empty string.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "INVALID_LAYOUT_NODE",
      "cause": "A step was supplied as something other than a record of properties.",
      "whatToChange": "Replace the reported node with an ordinary record containing its layout fields.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "INVALID_LAYOUT_NODE_ID",
      "cause": "A step's name is missing, empty, or otherwise not usable as a name.",
      "whatToChange": "Set the node or route-endpoint id at the reported path to a non-empty string.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "INVALID_LAYOUT_OPTIONS",
      "cause": "The placement settings you passed are not in an acceptable form.",
      "whatToChange": "Pass an options record; use direction \"right\" or \"down\", non-negative finite safe gaps/padding, and a non-negative safe-integer maxOperations.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "INVALID_LAYOUT_PRESENTATION",
      "cause": "The remembered positions you passed are not in an acceptable form.",
      "whatToChange": "Pass presentation as a record whose nodes member is an array, or omit presentation when no positions are being restored.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "INVALID_LAYOUT_PRESENTATION_NODE",
      "cause": "One remembered step position was supplied as something other than a record of properties.",
      "whatToChange": "Replace the reported presentation node with a record.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "INVALID_LAYOUT_PRESENTATION_NODE_ID",
      "cause": "A remembered position names its step in a form that cannot be used.",
      "whatToChange": "Set presentation nodeId to a non-empty string that identifies the intended node.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "INVALID_LAYOUT_RELAYOUT",
      "cause": "The request to redo placement for part of the drawing is not in an acceptable form.",
      "whatToChange": "Set relayout to true or false, or omit it.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "INVALID_LAYOUT_REQUEST",
      "cause": "The placement request as a whole is not a record of properties, so nothing could be placed.",
      "whatToChange": "Pass a request record containing scene and options records.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "INVALID_LAYOUT_ROUTE",
      "cause": "A connection was supplied as something other than a record of properties.",
      "whatToChange": "Replace the reported route with a record containing id, workflowPath, source, and target.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "INVALID_LAYOUT_ROUTE_ID",
      "cause": "A connection's name is missing, empty, or otherwise not usable as a name.",
      "whatToChange": "Set route id to a non-empty string unique in its workflow.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "INVALID_LAYOUT_SCENE",
      "cause": "The set of workflows, steps, and connections to place is not in an acceptable form.",
      "whatToChange": "Pass scene as a record and make workflows, groups, nodes, and routes arrays.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "INVALID_LAYOUT_WORKFLOW",
      "cause": "A workflow was supplied as something other than a record of properties.",
      "whatToChange": "Replace the reported workflow declaration with a record.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "INVALID_LAYOUT_WORKFLOW_PARENT",
      "cause": "The top-level workflow was given a parent, but nothing may sit above it.",
      "whatToChange": "Omit parentWorkflowPath on the root; on a child, set it exactly to workflowPath without its last segment.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "INVALID_LAYOUT_WORKFLOW_PATH",
      "cause": "A workflow's position in the hierarchy is empty or deeper than the supported limit.",
      "whatToChange": "Use a non-empty array of non-empty string segments no deeper than the supported workflow-path limit.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "LAYOUT_COLLECTION_LIMIT_EXCEEDED",
      "cause": "One of the lists given for placement is longer than the supported maximum.",
      "whatToChange": "Reduce the reported layout array to at most the fixed collection limit; splitting an invalid oversized request into supported scenes is required before retrying.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "LAYOUT_CONTAINMENT_DEPTH_EXCEEDED",
      "cause": "Groups are nested inside one another more deeply than placement supports.",
      "whatToChange": "Flatten parentGroupId nesting so the longest group ancestry is within the supported containment depth.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "LAYOUT_OPERATION_BUDGET_EXHAUSTED",
      "cause": "Placement ran out of its work allowance, so a simple predictable arrangement was used instead.",
      "whatToChange": "Increase options.maxOperations to a sufficient non-negative safe integer or reduce the scene’s workflows/groups/nodes/routes; unchanged input will continue to use deterministic fallback placement.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "LAYOUT_PROPERTY_LIMIT_EXCEEDED",
      "cause": "A record in the placement input carries more properties than the supported maximum.",
      "whatToChange": "Remove unsupported/excess own properties from the reported layout record so it stays within the fixed property count.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "LAYOUT_TEXT_LIMIT_EXCEEDED",
      "cause": "A property name in the placement input is longer than the supported maximum.",
      "whatToChange": "Shorten the reported layout string/property name to the fixed text limit.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "LAYOUT_VALUE_DEPTH_EXCEEDED",
      "cause": "Placement input nests more deeply than the supported maximum, so it was refused.",
      "whatToChange": "Flatten nested layout data so it stays within the fixed value-depth limit.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "LAYOUT_VALUE_LIMIT_EXCEEDED",
      "cause": "Placement input carries more values in total than the supported maximum.",
      "whatToChange": "Reduce the total admitted values in the layout request; retrying the same oversized value graph is invalid.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "MISSING_LAYOUT_SCENE_ROOT",
      "cause": "No top-level workflow was declared, so there is nothing to anchor the drawing on.",
      "whatToChange": "Add a workflow declaration whose workflowPath exactly equals scene.workflowPath.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "NON_PLAIN_LAYOUT_VALUE",
      "cause": "Placement input contains an exotic object instead of ordinary readable data.",
      "whatToChange": "Replace the exotic, inherited, sparse, unreadable, or otherwise unsupported value at the reported path with ordinary own data properties/arrays.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "SELF_ROUTED_LAYOUT_NODE",
      "cause": "A step connects to itself, so it was placed using a stable fallback order.",
      "whatToChange": "Remove the node-to-itself route or redirect it to a different node if fallback ordering is unwanted; otherwise the stable fallback is the supported result.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "STALE_LAYOUT_PRESENTATION_NODE",
      "cause": "A remembered position refers to a step that is no longer in the workflow, so it was dropped.",
      "whatToChange": "Delete the stale presentation.nodes entry or update its workflowPath/nodeId to a node that exists in the current scene.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "UNKNOWN_LAYOUT_ENTRY_NODE",
      "cause": "The starting step named for a workflow does not exist inside that workflow.",
      "whatToChange": "Set entryStepIdentity to the id of a declared node in that same workflow.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "UNKNOWN_LAYOUT_PARENT",
      "cause": "A workflow names a parent workflow that was never declared.",
      "whatToChange": "Declare the referenced parent workflow/group in the same required scope, or correct parentWorkflowPath/parentGroupId to an existing parent.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "UNKNOWN_LAYOUT_ROUTE_ENDPOINT",
      "cause": "A connection names a step at one of its ends that was never declared.",
      "whatToChange": "Correct source/target id to a declared node in the route’s workflow, or add the missing node.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "UNKNOWN_LAYOUT_WORKFLOW",
      "cause": "A group names a workflow it belongs to that was never declared.",
      "whatToChange": "Correct the entity workflowPath to a declared workflow, or add that workflow declaration.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "ACCESSOR_ROUTING_VALUE",
      "cause": "A connection-drawing value computes itself on read; this input must be plain stored data.",
      "whatToChange": "Replace the getter/setter or sparse accessor slot at the reported edge-routing path with an own stored data property.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "CYCLIC_ROUTING_VALUE",
      "cause": "Connection-drawing input refers back to itself in a loop, which cannot be processed.",
      "whatToChange": "Copy edge-routing input into an acyclic data tree and remove self/back references.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "DISCONNECTED_ROUTING_WORKFLOW",
      "cause": "A workflow is not reachable from the top-level workflow, so its connections cannot be drawn.",
      "whatToChange": "Make every workflowPath descend from scene.workflowPath and include its parent declarations.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "DUPLICATE_ROUTING_NODE_ID",
      "cause": "Two steps given for connection drawing share one name within the same workflow.",
      "whatToChange": "Give each routing node a unique id within its workflowPath.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "DUPLICATE_ROUTING_ROUTE_ID",
      "cause": "Two connections given for drawing share one name within the same workflow.",
      "whatToChange": "Give each routing route a unique id within its workflowPath.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "DUPLICATE_ROUTING_WORKFLOW_ID",
      "cause": "Two workflows given for connection drawing occupy the same position in the hierarchy.",
      "whatToChange": "Give every routing workflow a unique structured workflowPath.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "EDGE_ROUTING_BUDGET_EXHAUSTED",
      "cause": "Drawing the connection lines ran out of its work allowance, so simple predictable lines were used.",
      "whatToChange": "Increase options.maxOperations to a sufficient non-negative safe integer or reduce routing scene complexity; unchanged input keeps the deterministic bounded fallback.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "EDGE_ROUTING_FALLBACK_LIMIT_EXCEEDED",
      "cause": "Even the simple fallback could not find a clear path for every line in this drawing.",
      "whatToChange": "Reduce nodes/routes/obstacles in the affected workflow or reposition nodes to leave a collision-free corridor; the hard-bounded fallback cannot process the unchanged scene.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "EDGE_ROUTING_FREEZE_LIMIT_EXCEEDED",
      "cause": "The finished connection lines hold more detail than the fixed output limit allows.",
      "whatToChange": "Reduce routes and retained path points so the immutable routing result fits the fixed output-object limit; retrying unchanged input is invalid.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "EDGE_ROUTING_LANE_LIMIT_EXCEEDED",
      "cause": "Too many lines share one corridor to be separated at the configured spacing, so some overlap.",
      "whatToChange": "Increase usable geometric space or reduce laneSpacing/number of bundled routes so parallel paths can be separated without conflicts.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "EDGE_ROUTING_NO_PREFERRED_CORRIDOR",
      "cause": "No clear preferred corridor was found for a line, so a simple predictable path was used.",
      "whatToChange": "Reposition/resize nodes or reduce obstacleClearance/laneSpacing to leave an in-frame preferred corridor; otherwise accept the deterministic exterior fallback path.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "EDGE_ROUTING_SEARCH_LIMIT_EXCEEDED",
      "cause": "The search for a tidy path hit its fixed ceiling, so a simple predictable path was used.",
      "whatToChange": "Simplify/reposition obstacles or reduce scene complexity so preferred-path search stays under its fixed ceilings; otherwise accept deterministic bounded fallback routing.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "EXECUTABLE_ROUTING_VALUE",
      "cause": "Connection-drawing input contains runnable code where only plain data is accepted.",
      "whatToChange": "Remove functions from edge-routing input and provide only plain stored data.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "INSUFFICIENT_ROUTING_PORT_CAPACITY",
      "cause": "One side of a step has too many lines attached to space them apart as configured.",
      "whatToChange": "Reduce connections on the affected node side, enlarge/reposition the node, or lower configured lane spacing/clearance so unique outward endpoint anchors fit.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "INVALID_EDGE_ROUTING_OPTIONS",
      "cause": "The settings passed for drawing connection lines are not in an acceptable form.",
      "whatToChange": "Pass an options record whose numeric fields are finite non-negative safe values and whose integer fields, including maxOperations, are safe integers.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "INVALID_EDGE_ROUTING_REQUEST",
      "cause": "The request to draw connection lines is not a record of properties, so nothing was drawn.",
      "whatToChange": "Pass an edge-routing request record containing scene and options records.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "INVALID_EDGE_ROUTING_SCENE",
      "cause": "The arrangement of workflows and steps to draw lines over is not in an acceptable form.",
      "whatToChange": "Pass scene as a record with array collections; for scoped input, each workflow’s nodes and routes must also be arrays.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "INVALID_ROUTING_GEOMETRY",
      "cause": "A box given for connection drawing has missing, impossible, or non-numeric position or size.",
      "whatToChange": "Use finite safe x/y coordinates and strictly positive finite safe width/height, with sums and derived lane geometry still safely representable.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "INVALID_ROUTING_NODE",
      "cause": "A step given for connection drawing was supplied as something other than a record of properties.",
      "whatToChange": "Replace the reported routing node with an ordinary record.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "INVALID_ROUTING_NODE_ID",
      "cause": "A step name given for connection drawing is missing, empty, or otherwise unusable.",
      "whatToChange": "Set node id to a non-empty string.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "INVALID_ROUTING_ROUTE",
      "cause": "A connection given for drawing was supplied as something other than a record of properties.",
      "whatToChange": "Replace the reported routing route with an ordinary record containing id, source, and target.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "INVALID_ROUTING_ROUTE_ID",
      "cause": "A connection name given for drawing is missing, empty, or otherwise unusable.",
      "whatToChange": "Set route id to a non-empty string unique within its workflow.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "INVALID_ROUTING_WORKFLOW",
      "cause": "A workflow given for connection drawing was supplied as something other than a record of properties.",
      "whatToChange": "Replace the reported routing workflow with an ordinary record.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "INVALID_ROUTING_WORKFLOW_PARENT",
      "cause": "The top-level workflow in the drawing was given a parent, but nothing may sit above it.",
      "whatToChange": "Omit parentWorkflowPath on the root; on a child set it to the immediate prefix of workflowPath.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "INVALID_ROUTING_WORKFLOW_PATH",
      "cause": "A workflow's position in the drawing hierarchy is empty or deeper than the supported limit.",
      "whatToChange": "Use a non-empty array of non-empty string segments within the supported path-depth limit.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "MISMATCHED_ROUTING_GEOMETRY",
      "cause": "The top-level workflow reports two different sets of coordinates for itself, and they must agree.",
      "whatToChange": "Make root localBounds equal bounds; for children/nodes, make absolute bounds equal parent/workflow origin plus localBounds with matching dimensions.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "MISMATCHED_ROUTING_WORKFLOW_PATH",
      "cause": "A connection joins steps that do not both live in the workflow that declares it.",
      "whatToChange": "For flat input, keep route and both endpoints in its declared workflow; for scoped model-owned input, remove redundant workflowPath fields and keep owned nodes in their producing workflow.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "MISSING_ROUTING_SCENE_ROOT",
      "cause": "No top-level workflow was declared, so connection lines have nothing to be drawn within.",
      "whatToChange": "Add a workflow declaration whose workflowPath exactly equals scene.workflowPath.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "NON_PLAIN_ROUTING_VALUE",
      "cause": "Connection-drawing input contains an exotic object instead of ordinary readable data.",
      "whatToChange": "Replace the exotic, inherited, sparse, unreadable, or unsupported value with ordinary own data properties and dense arrays.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "OVERLAPPING_ROUTING_NODES",
      "cause": "Two steps in the same workflow sit on top of each other, leaving no room for lines.",
      "whatToChange": "Move or resize nodes so their interiors do not overlap within the same workflow.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "ROUTING_COLLECTION_LIMIT_EXCEEDED",
      "cause": "One of the lists given for connection drawing is longer than the supported maximum.",
      "whatToChange": "Reduce the reported/global workflow, node, or route collection to the fixed maximum before retrying.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "ROUTING_NODE_OUTSIDE_WORKFLOW",
      "cause": "A step is positioned outside the bounds of the workflow that owns it.",
      "whatToChange": "Move/resize the node so its local bounds remain wholly inside its owning workflow bounds.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "ROUTING_PROPERTY_LIMIT_EXCEEDED",
      "cause": "A record in the connection-drawing input carries more properties than the supported maximum.",
      "whatToChange": "Remove excess own properties from the reported routing record so it stays under the fixed property limit.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "ROUTING_TEXT_LIMIT_EXCEEDED",
      "cause": "A piece of text in the connection-drawing input is longer than the supported maximum.",
      "whatToChange": "Shorten the reported routing id/path text to the fixed text limit.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "ROUTING_VALUE_DEPTH_EXCEEDED",
      "cause": "Connection-drawing input nests more deeply than the supported maximum, so it was refused.",
      "whatToChange": "Flatten nested routing data to the fixed value-depth limit.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "ROUTING_VALUE_LIMIT_EXCEEDED",
      "cause": "Connection-drawing input carries more values in total than the supported maximum.",
      "whatToChange": "Reduce total admitted values across the routing request; unchanged oversized input is not retryable.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "ROUTING_WORKFLOW_OUTSIDE_PARENT",
      "cause": "A nested workflow is positioned outside the bounds of the workflow that contains it.",
      "whatToChange": "Move/resize the child workflow so its local bounds remain wholly inside its parent workflow frame.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "UNKNOWN_ROUTING_ENDPOINT",
      "cause": "A connection names a step at one of its ends that was never declared for drawing.",
      "whatToChange": "Correct source/target to a node declared in the route’s workflow, or add the missing node.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "UNKNOWN_ROUTING_WORKFLOW",
      "cause": "A step claims to belong to a workflow that was never declared for drawing.",
      "whatToChange": "Correct the node/route workflowPath to a declared workflow, or declare that workflow.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "UNKNOWN_ROUTING_WORKFLOW_PARENT",
      "cause": "A workflow in the drawing names a parent workflow that was never declared.",
      "whatToChange": "Declare the immediate parent workflow or correct parentWorkflowPath to an existing immediate prefix.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "EDGE_READABILITY_ACCESSOR_INPUT",
      "cause": "A readability-check value computes itself on read; this input must be plain stored data.",
      "whatToChange": "Replace the getter/setter or sparse accessor array slot at the reported path with an own stored data property.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "EDGE_READABILITY_AGGREGATE_POINT_LIMIT_EXCEEDED",
      "cause": "The connection lines together contain more turning points than the readability check can examine.",
      "whatToChange": "Reduce the combined number of route points below the fixed aggregate point limit; retrying unchanged paths is invalid.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "EDGE_READABILITY_AGGREGATE_TEXT_LIMIT_EXCEEDED",
      "cause": "The labels together contain more text than the readability check can examine.",
      "whatToChange": "Shorten/remove label, id, role, or path strings so their combined text units fit the aggregate limit.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "EDGE_READABILITY_BUDGET_EXCEEDED",
      "cause": "The readability check ran out of its work allowance and stopped before examining everything.",
      "whatToChange": "Increase options.maxOperations or reduce route/segment/label complexity; unchanged input returns the same empty bounded fallback result.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "EDGE_READABILITY_COLLECTION_LIMIT_EXCEEDED",
      "cause": "One of the lists given to the readability check is longer than its fixed maximum.",
      "whatToChange": "Reduce the reported routes, labels, points, or path array to its fixed maximum.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "EDGE_READABILITY_CYCLIC_INPUT",
      "cause": "Readability-check input refers back to itself in a loop, which cannot be processed.",
      "whatToChange": "Copy readability input into an acyclic tree and remove self/back references.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "EDGE_READABILITY_DIAGONAL_SEGMENT",
      "cause": "A connection line runs diagonally, but drawn lines must travel only horizontally or vertically.",
      "whatToChange": "Change consecutive absolute and local route points so each segment changes only x or only y.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "EDGE_READABILITY_DUPLICATE_LABEL",
      "cause": "A connection was given more than one label, but each may carry at most one.",
      "whatToChange": "Keep at most one label descriptor for each workflowPath/edgeId route identity.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "EDGE_READABILITY_DUPLICATE_ROUTE",
      "cause": "The same connection name appears twice in the readability check input.",
      "whatToChange": "Give each route a unique id within its workflowPath.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "EDGE_READABILITY_EMPTY_WORKFLOW_PATH",
      "cause": "A workflow position in the readability check input is empty and so identifies nothing.",
      "whatToChange": "Provide a non-empty workflowPath array for the route, endpoint, or label.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "EDGE_READABILITY_ENDPOINT_SCOPE_MISMATCH",
      "cause": "A connection starts in a different workflow from the one it claims to belong to.",
      "whatToChange": "Set both source.workflowPath and target.workflowPath equal to the route workflowPath.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "EDGE_READABILITY_EXECUTABLE_INPUT",
      "cause": "Readability-check input contains runnable code where only plain data is accepted.",
      "whatToChange": "Remove functions from readability input and provide plain data only.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "EDGE_READABILITY_INVALID_LANE_INDEX",
      "cause": "A line's corridor position is negative or not a whole number, so it cannot be used.",
      "whatToChange": "Set laneIndex to a non-negative safe integer.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "EDGE_READABILITY_INVALID_NUMBER",
      "cause": "A number in the readability check input is missing, infinite, or otherwise unusable.",
      "whatToChange": "Replace the reported numeric field with a finite number.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "EDGE_READABILITY_INVALID_OPERATION_LIMIT",
      "cause": "The work allowance given to the readability check is not a usable limit.",
      "whatToChange": "Set options.maxOperations to a non-negative safe integer.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "EDGE_READABILITY_INVALID_PORT_OFFSET",
      "cause": "A line's attachment distance along a step edge is negative, which is not possible.",
      "whatToChange": "Set the source/target port offset to a finite number greater than or equal to zero.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "EDGE_READABILITY_INVALID_PORT_SIDE",
      "cause": "A line claims to attach to a side of a step that is not one of the four sides.",
      "whatToChange": "Set the port side to exactly top, right, bottom, or left.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "EDGE_READABILITY_INVALID_STRING",
      "cause": "A value that must be text was supplied as something other than text.",
      "whatToChange": "Provide a string at the reported field; ids and required path segments must also be non-empty.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "EDGE_READABILITY_INVALID_TREATMENT",
      "cause": "The style requested for showing line crossings is not one the designer recognises.",
      "whatToChange": "Set crossingTreatment to one of the implemented values: bridge, gap, halo, or elevation.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "EDGE_READABILITY_INVALID_TREATMENT_SIZE",
      "cause": "The size requested for the crossing marker is zero or negative, so it cannot be drawn.",
      "whatToChange": "Set treatmentSize to a positive finite number.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "EDGE_READABILITY_MISSING_FIELD",
      "cause": "A field the readability check requires was absent from the input.",
      "whatToChange": "Add the required own data property named by the diagnostic path.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "EDGE_READABILITY_NON_PLAIN_INPUT",
      "cause": "Readability-check input contains an exotic object that could not be read as ordinary data.",
      "whatToChange": "Replace the exotic/unreadable record or array with an ordinary record or dense ordinary array of own data properties.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "EDGE_READABILITY_OUTPUT_LIMIT_EXCEEDED",
      "cause": "The readability check would produce more results than its fixed output limit allows.",
      "whatToChange": "Reduce intersecting routes/crossings and nonblank labels so crossing/label/result objects fit fixed output limits; unchanged input is not retryable.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "EDGE_READABILITY_POINT_COUNT_MISMATCH",
      "cause": "A line is described with two different numbers of turning points, and the counts must match.",
      "whatToChange": "Provide exactly one localPoints entry for every points entry, in the same order.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "EDGE_READABILITY_ROUTE_TOO_SHORT",
      "cause": "A connection line was given fewer than the two points needed to draw anything.",
      "whatToChange": "Provide at least two points and two corresponding localPoints for the route.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "EDGE_READABILITY_SCOPE_FRAME_MISMATCH",
      "cause": "Lines in one workflow are measured against different origins, but they must share one.",
      "whatToChange": "Use one consistent absolute-to-local translation for every route sharing a workflowPath.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "EDGE_READABILITY_SOURCE_PORT_MISMATCH",
      "cause": "A line does not actually begin at the attachment point it claims to start from.",
      "whatToChange": "Make sourcePort.point equal points[0] and sourcePort.localPoint equal localPoints[0].",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "EDGE_READABILITY_TARGET_PORT_MISMATCH",
      "cause": "A line does not actually end at the attachment point it claims to finish at.",
      "whatToChange": "Make targetPort.point equal the final points entry and targetPort.localPoint equal the final localPoints entry.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "EDGE_READABILITY_TEXT_LIMIT_EXCEEDED",
      "cause": "A single piece of label text is longer than the readability check allows.",
      "whatToChange": "Shorten the reported string to the fixed per-string text limit.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "EDGE_READABILITY_TRANSLATION_MISMATCH",
      "cause": "The two descriptions of a line are shifted inconsistently, so they do not describe one path.",
      "whatToChange": "Make each local point equal its absolute point minus one constant workflow-frame translation, preserving horizontal/vertical orientation.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "EDGE_READABILITY_TREATMENT_PRECISION_COLLAPSE",
      "cause": "A crossing marker cannot be drawn accurately at that position because the coordinates are too crowded.",
      "whatToChange": "Use smaller-magnitude/less-crowded coordinates or a representable positive treatmentSize so the crossing interval has nonzero equal world/local length.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "EDGE_READABILITY_UNKNOWN_LABEL_ROUTE",
      "cause": "A label does not clearly belong to any one connection, so it cannot be placed.",
      "whatToChange": "Change label workflowPath/edgeId to identify exactly one supplied route, or remove the orphan label.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "EDGE_READABILITY_UNREPRESENTABLE_GEOMETRY",
      "cause": "Two positions are so far apart that the distance between them cannot be represented.",
      "whatToChange": "Reduce coordinate magnitude/separation so differences, midpoints, translations, segment lengths, and frame reconstruction remain finite and exactly representable.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "EDGE_READABILITY_ZERO_LENGTH_SEGMENT",
      "cause": "A connection line repeats the same point twice, producing a segment with no length.",
      "whatToChange": "Remove duplicate consecutive points, and ensure the corresponding local segment also has nonzero length.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "connectivity"
      ],
      "topicId": "connectivity"
    },
  {
      "code": "DESIGNER_CONTENT_REGISTRATION_MISSING",
      "cause": "A node has a resolved shape and an exact content key selected by the inline, custom-rule, shape, or global fallback precedence, but the active renderer received no content registry or that registry has no own property for the selected key. The lookup therefore keeps the built-in text fallback and does not try a shadowed lower-precedence key.",
      "whatToChange": "Read safeDetails.contentKey and add that exact key to the active renderer's content registry (ReactWorkflowContentRegistry, VueWorkflowContentRegistry, or VanillaWorkflowContentRegistry), using a schemaVersion 1 registration for the matching adapter with at least one supported slot. If custom content was not intended, remove or correct the winning inline/custom/shape/fallback key (and any unwanted lower-precedence candidate) and recompile the scene so no invalid delivery is selected; retrying the unchanged lookup cannot resolve a missing registration.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "inline-content"
      ],
      "topicId": "inline-content"
    },
  {
      "code": "DESIGNER_CONTENT_REGISTRATION_INCOMPATIBLE",
      "cause": "The selected key exists, but the renderer cannot admit its registry or registration: it is not an inspectable object with own data properties, schemaVersion is not 1, adapter does not exactly match react/vue/vanilla, slots is not an object, slot reflection fails, no published slot contains an adapter-native implementation, or lifecycle-property reflection fails. React and Vanilla admit function-valued slots; Vue admits component functions or objects.",
      "whatToChange": "Replace the selected entry named by safeDetails.contentKey with a schemaVersion 1 registration whose adapter exactly matches the mounted renderer and whose own slots data property contains at least one of full-content, leading-icon, trailing-icon, eyebrow, title, body, badges, or footer with the correct adapter-native value. Supply onLifecycle as an ordinary function if used. Do not substitute a different registry key or rely on an inherited/accessor property: lookup is exact and own-property based, and it does not fall through to a lower-precedence content key.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "inline-content"
      ],
      "topicId": "inline-content"
    },
  {
      "code": "DESIGNER_CONTENT_RENDER_FAILED",
      "cause": "The selected registration passed lookup, but the adapter-native implementation for safeDetails.slot failed while being drawn. React reports an error caught by ReactContentErrorBoundary, Vue reports an error captured by VueContentSlot, and Vanilla reports either a thrown error or a return value that is neither a DOM Node nor a disposable. Lifecycle-observer exceptions are swallowed separately and do not produce this code.",
      "whatToChange": "Fix or replace the implementation at safeDetails.contentKey and safeDetails.slot so it renders without throwing; a Vanilla implementation must return a DOM Node or an object with dispose(). Update the renderer with a new registration/implementation reference so the failed boundary or retained failure is reset, or remove that slot/content selection to use the built-in visible fallback. Retrying the unchanged failed identity or expecting a lower-precedence content key to run is not supported.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "inline-content"
      ],
      "topicId": "inline-content"
    },
  {
      "code": "DESIGNER_PLAYGROUND_RENDERER_MOUNT_FAILED",
      "cause": "The selected renderer adapter threw while mounting or returned a mount handle that was not an object with a dispose function; the same diagnostic is also returned if the host container cannot commit the candidate mount. The failed adapter is named in safeDetails.adapter, and the previous committed mount is retained when one exists.",
      "whatToChange": "Fix the adapter identified by safeDetails.adapter so its mount completes for the supplied canonical state and scene and returns { dispose: () => void }; also ensure the host container accepts replaceChildren. Then activate that renderer again. Do not change the renderer-neutral workflow merely to suppress an adapter mount failure.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "playground"
      ],
      "topicId": "playground"
    },
  {
      "code": "DESIGNER_PLAYGROUND_PROFILE_COMPILE_FAILED",
      "cause": "The candidate profile passed portable-profile admission and compileDesignerProfile, but the core compile call threw while the profile studio was applying it to the current workflow, design, and registrations. The studio therefore keeps its last valid view.",
      "whatToChange": "Correct the candidate profile or the fixed workflow/design/registration input that makes core compilation throw, then call applyProfile again. Retrying the unchanged inputs has no supported benefit because this code is emitted only for a thrown compile, not for an ordinary diagnostic result.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "playground"
      ],
      "topicId": "playground"
    },
  {
      "code": "DESIGNER_PLAYGROUND_NESTED_OWNER_AMBIGUOUS",
      "cause": "Within one workflow, a second parent step has the same subWorkflowId as an earlier parent step, so two steps claim the same direct child workflow.",
      "whatToChange": "Leave exactly one owner step pointing to that child identity: remove the extra subWorkflowId or change it to the identity of a different direct child. Each direct child that is referenced must have one unambiguous owner in its immediate parent workflow.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "playground"
      ],
      "topicId": "playground"
    },
  {
      "code": "DESIGNER_PLAYGROUND_PROFILE_FOCUS_NOT_FOUND",
      "cause": "The requested non-theme focus does not match the canonical scene: a connectivity focus needs a route with the exact routeId and workflowPath, while shape, node-rule, and content focus need a node with the exact nodeId and workflowPath.",
      "whatToChange": "Use an existing canonical-scene node or route identity with its full workflowPath, or use { kind: 'theme' } when no node or route focus is required. Reapplying the profile with an absent ID/path pair will keep failing and retain the previous view.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "playground"
      ],
      "topicId": "playground"
    },
  {
      "code": "DESIGNER_PLAYGROUND_PROFILE_FOCUS_INVALID",
      "cause": "The profile studio could not copy the requested focus into its supported focus union, for example because the value is missing/malformed or a non-theme focus does not provide an iterable workflowPath.",
      "whatToChange": "Pass one supported shape: { kind: 'theme' }; { kind: 'shape' | 'node-rule' | 'content', workflowPath: string[], nodeId: string }; or { kind: 'connectivity', workflowPath: string[], routeId: string }. Use inert owned arrays and records rather than accessors or exotic objects.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "playground"
      ],
      "topicId": "playground"
    },
  {
      "code": "DESIGNER_PLAYGROUND_PROFILE_STUDIO_NOT_OPEN",
      "cause": "applyProfile was called before the profile studio had a current view, which means open had not completed successfully.",
      "whatToChange": "Await session.open() and require its result to be ok before calling applyProfile. If open fails, correct the diagnostics returned by open first; repeatedly applying candidates to the unopened session is not valid.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "playground"
      ],
      "topicId": "playground"
    },
  {
      "code": "DESIGNER_PLAYGROUND_COMPOSITION_LIMIT_EXCEEDED",
      "cause": "Ownership validation discovered more than 50,000 workflows while traversing the root and all nested subWorkflows, exceeding the playground's fixed owned-value count boundary.",
      "whatToChange": "Reduce the root workflow's nested subWorkflow tree to at most 50,000 workflow records before opening or applying it. Splitting or removing nested branches is required; retrying the same oversized tree is not valid.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "playground"
      ],
      "topicId": "playground"
    },
  {
      "code": "DESIGNER_PLAYGROUND_SAMPLE_NODE_IDENTITY_DUPLICATE",
      "cause": "Two steps in the same workflow scope have the same nonblank step.id. Identity uniqueness is checked independently within each workflow, so the same ID in a different nested scope is not this failure.",
      "whatToChange": "Give every step in the reported workflowPath a unique nonblank id. If an ID changes, update connection targets, node design addresses, selections, and other scoped references to that step.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "playground"
      ],
      "topicId": "playground"
    },
  {
      "code": "DESIGNER_PLAYGROUND_NESTED_OWNER_UNRESOLVED",
      "cause": "A step's nonblank subWorkflowId matches either zero or more than one direct child in its workflow's subWorkflows array; the owner must resolve exactly one immediate child by that child's id, or key when id is absent.",
      "whatToChange": "Set the reported owner step's subWorkflowId to the unique identity of exactly one direct child, and remove or rename duplicate direct-child identities. Do not point to a descendant that is not an immediate child of the owner step's workflow.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "playground"
      ],
      "topicId": "playground"
    },
  {
      "code": "DESIGNER_PLAYGROUND_COMPOSITION_INVALID",
      "cause": "The composition session could not construct or compile the candidate: admission may reject non-owned data, an edit may violate the active-path/node/connection/geometry contract, ownership traversal may encounter malformed identities, or core compile may throw. The previous draft and scene are retained.",
      "whatToChange": "Correct the attempted edit for the current active workflowPath: use existing scoped node/connection IDs, nonblank labels and targets, finite positions, positive finite sizes, and remove outgoing connections before their source node; pass plain owned data and a candidate that core can compile. Then apply the corrected edit again.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "playground"
      ],
      "topicId": "playground"
    },
  {
      "code": "DESIGNER_PLAYGROUND_COMPOSITION_NOT_OPEN",
      "cause": "An edit was applied while the composition session had no compiled snapshot because open had not completed successfully.",
      "whatToChange": "Await session.open() and require an ok result before calling apply. If open returns diagnostics, correct that initial workflow/design/profile problem first; edits cannot initialize the session.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "playground"
      ],
      "topicId": "playground"
    },
  {
      "code": "DESIGNER_PLAYGROUND_HISTORY_INPUT_INVALID",
      "cause": "History admission could not clone a profile/focus or workflow edit as inert owned data. Rejected forms include functions, symbols, bigint values, cycles, custom-prototype records, accessors, sparse or extended arrays, depth over 64, or more than 50,000 visited values.",
      "whatToChange": "Convert the profile, focus, or edit to plain own-data records and dense ordinary arrays containing only supported primitive/data values, with no cycles or accessors and within the depth/count bounds, then submit it again.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "playground"
      ],
      "topicId": "playground"
    },
  {
      "code": "DESIGNER_PLAYGROUND_HISTORY_DISPOSED",
      "cause": "The history session was disposed before the requested operation began or while an asynchronous profile, workflow, or replacement preview operation was in flight.",
      "whatToChange": "No retry or input change is valid on that disposed session. Create and open coordinated profile-studio and composition sessions, create a new history session from them, and issue the operation on the new live session.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "playground"
      ],
      "topicId": "playground"
    },
  {
      "code": "DESIGNER_PLAYGROUND_PROFILE_SOURCE_UNAVAILABLE",
      "cause": "A profile-studio apply reported success, but the accepted snapshot has no retained portable DesignerProfile source, so history cannot record a replayable/exportable profile for that transition.",
      "whatToChange": "There is no supported repair for the missing source inside the current transition. Recreate the coordinated profile studio, composition session, and history session from the original portable profile source, and apply future profile changes through that profile-studio/history boundary rather than introducing only compiled snapshots.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "playground"
      ],
      "topicId": "playground"
    },
  {
      "code": "DESIGNER_PLAYGROUND_HISTORY_UNDO_UNAVAILABLE",
      "cause": "The history cursor is already at the oldest retained entry, so cursor - 1 is outside the bounded history. Entries older than the configured history limit have already been discarded.",
      "whatToChange": "Do not retry undo while canUndo is false. No input change can recover a pruned or pre-session state from this history; restore such a state from an external saved snapshot, or make a new successful edit if the goal is to create a future undo point.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "playground"
      ],
      "topicId": "playground"
    },
  {
      "code": "DESIGNER_PLAYGROUND_HISTORY_REDO_UNAVAILABLE",
      "cause": "The history cursor is already at the newest retained entry. This also occurs after a successful edit made from an undone position, because recording that edit truncates the former redo branch.",
      "whatToChange": "Do not retry redo while canRedo is false. Redo becomes valid only after a successful undo and before any divergent profile/workflow/replacement edit; a truncated redo branch cannot be recovered from this history.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "playground"
      ],
      "topicId": "playground"
    },
  {
      "code": "DESIGNER_PLAYGROUND_REPLACEMENT_COMPILE_FAILED",
      "cause": "The replacement envelope was admitted and its portable profile compiled, but core compile threw while previewing that profile together with the replacement workflow and design. No replacement preview or history transition is created.",
      "whatToChange": "Correct the replacement profile/workflow/design combination, or the session registrations it exercises, so core compile completes, then call previewReplacement again. Pass the resulting successful preview to replace; do not call replace with the failed candidate itself.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "playground"
      ],
      "topicId": "playground"
    },
  {
      "code": "DESIGNER_PLAYGROUND_REPLACEMENT_PREVIEW_INVALID",
      "cause": "replace did not receive the exact successful preview object issued by this history session at its current revision, or that one-use preview no longer retains its portable profile source. Cloned/reconstructed, foreign-session, stale-after-history-transition, and already-consumed previews are rejected.",
      "whatToChange": "Call previewReplacement on the same live history session, require ok, and pass that exact returned preview object to replace before undo, redo, or another successful history transition changes the revision. Do not clone, serialize, reconstruct, reuse, or transfer the preview between sessions.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "playground"
      ],
      "topicId": "playground"
    },
  {
      "code": "DESIGNER_LOCAL_WORKSPACE_INPUT_INVALID",
      "cause": "The IndexedDB store rejected the request before any transaction because the workspace id was blank, the expected revision was not null or a non-negative safe integer, or the workspace state was not valid, plain, owned, structured-cloneable data with admissible profiles, workflows, designs, imports, samples, and handles.",
      "whatToChange": "Supply a non-blank workspace id, use null or the current non-negative safe-integer revision, and rebuild the state as valid plain cloneable workspace data. Retrying the same rejected value cannot succeed.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "storage"
      ],
      "topicId": "storage"
    },
  {
      "code": "DESIGNER_LOCAL_WORKSPACE_COMMIT_FAILED",
      "cause": "An IndexedDB write was issued, but the read-write transaction aborted before commit; the store therefore reports failure and retains the prior durable revision.",
      "whatToChange": "Keep the retained revision and retry the complete save or flush after IndexedDB can commit transactions again; do not assume any part of the candidate became durable.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "storage"
      ],
      "topicId": "storage"
    },
  {
      "code": "DESIGNER_LOCAL_WORKSPACE_OPEN_FAILED",
      "cause": "Opening or upgrading the configured IndexedDB database threw, was blocked, emitted an error, returned no database, or failed while creating the required object store.",
      "whatToChange": "Retry from a fresh page or store after the browser can open and upgrade the local database without being blocked; until then, preserve work outside this unavailable local store because the load falls back to the supplied starting state.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "storage"
      ],
      "topicId": "storage"
    },
  {
      "code": "DESIGNER_LOCAL_WORKSPACE_REVISION_CONFLICT",
      "cause": "The durable record's actual revision no longer equals the expected revision supplied with the save, so optimistic concurrency refuses to overwrite the newer state.",
      "whatToChange": "Reload the durable workspace, reconcile or reapply the local change, and save against the returned actual revision. Repeating the stale expected revision remains refused.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "storage"
      ],
      "topicId": "storage"
    },
  {
      "code": "DESIGNER_LOCAL_WORKSPACE_REVISION_EXHAUSTED",
      "cause": "Advancing the current durable revision would produce a value outside the non-negative safe-integer revision contract, so no further save can be ordered safely.",
      "whatToChange": "Export the workspace and reset its browser-local storage, then start from a fresh revision. Retrying this workspace without resetting it is not valid.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "storage"
      ],
      "topicId": "storage"
    },
  {
      "code": "DESIGNER_LOCAL_WORKSPACE_MIGRATED",
      "cause": "A valid legacy version-0 workspace record was loaded and atomically rewritten in the current local storage envelope while preserving its revision and admitted state.",
      "whatToChange": "No correction or retry is required. Review the restored workspace before continuing, as requested by the diagnostic's action detail.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "storage"
      ],
      "topicId": "storage"
    },
  {
      "code": "DESIGNER_LOCAL_WORKSPACE_RECORD_QUARANTINED",
      "cause": "The current stored workspace could not be admitted, so its raw value was retained in the bounded quarantine and the last valid revision, or the validated bootstrap when no last-valid state existed, was restored.",
      "whatToChange": "Inspect the quarantine or reset the local workspace, and review the restored state before editing. The quarantine already succeeded, so retrying the same load is not a required correction.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "storage"
      ],
      "topicId": "storage"
    },
  {
      "code": "DESIGNER_LOCAL_WORKSPACE_RECORD_CORRUPT",
      "cause": "The current stored workspace record failed admission and the attempt to publish its quarantine also failed, so only the usable prior revision or fallback remains active.",
      "whatToChange": "Keep and export the retained usable state, then retry loading after IndexedDB writes work so the damaged record can be quarantined, or reset the local workspace. Do not treat the corrupt current record as recoverable workspace data.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "storage"
      ],
      "topicId": "storage"
    },
  {
      "code": "DESIGNER_LOCAL_WORKSPACE_QUARANTINE_FAILED",
      "cause": "The store identified an inadmissible current record but the IndexedDB transaction that would replace it with a quarantined record and usable restored state did not complete.",
      "whatToChange": "Retry the load after IndexedDB can write transactions, or export the retained usable state and reset local storage. The damaged record can be reported again until quarantine succeeds.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "storage"
      ],
      "topicId": "storage"
    },
  {
      "code": "DESIGNER_LOCAL_WORKSPACE_STORE_CLOSED",
      "cause": "A load or save reached a store whose close had begun or completed, or the database open completed only after the store had closed.",
      "whatToChange": "Create or reload a live persistence store and repeat the operation there. The closed store cannot be reopened by retrying the same instance.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "storage"
      ],
      "topicId": "storage"
    },
  {
      "code": "DESIGNER_LOCAL_WORKSPACE_MIGRATION_FAILED",
      "cause": "The legacy workspace was valid and usable, but the transaction that would publish its current-schema envelope failed; the admitted legacy revision and state remain active without a successful format upgrade.",
      "whatToChange": "Preserve the retained state and retry loading after IndexedDB can commit the migration. Changing the valid workspace contents is not the correction.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "storage"
      ],
      "topicId": "storage"
    },
  {
      "code": "DESIGNER_LOCAL_WORKSPACE_INDEXEDDB_UNAVAILABLE",
      "cause": "Reading the IndexedDB factory threw, or the current runtime did not provide a factory with an open function, so browser-local persistence cannot begin.",
      "whatToChange": "Use a runtime that provides accessible IndexedDB and reopen the workspace; meanwhile export or otherwise preserve the work because this implementation has no durable local fallback.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "storage"
      ],
      "topicId": "storage"
    },
  {
      "code": "DESIGNER_LOCAL_WORKSPACE_REQUEST_FAILED",
      "cause": "An individual object-store get or put request failed, or constructing the object-store request/transaction plan threw, so the enclosing transaction was aborted as a request failure.",
      "whatToChange": "Retry the whole load or save after the browser can complete IndexedDB requests; do not assume the failed request or any companion operation took effect.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "storage"
      ],
      "topicId": "storage"
    },
  {
      "code": "DESIGNER_LOCAL_WORKSPACE_TRANSACTION_FAILED",
      "cause": "The store could not create the read-write transaction, the transaction failed or aborted before a request-specific or commit-specific failure applied, or it completed without a planned result.",
      "whatToChange": "Retry the complete operation after IndexedDB transactions are available. Treat the group as atomic: none of its intended state should be assumed durable.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "storage"
      ],
      "topicId": "storage"
    },
  {
      "code": "DESIGNER_LOCAL_WORKSPACE_SESSION_DISPOSED",
      "cause": "A persistence-session operation was requested after that session had been disposed, so it is no longer permitted to read or write through its store coordination state.",
      "whatToChange": "Open a new persistence session from the durable workspace and apply the operation there. Retrying on the disposed session cannot succeed.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "storage"
      ],
      "topicId": "storage"
    },
  {
      "code": "DESIGNER_PROFILE_FOLDER_INSECURE_CONTEXT",
      "cause": "The browser profile-folder adapter is running outside a secure context, where direct folder access is deliberately unavailable.",
      "whatToChange": "Use canonical import and export on this page, or reopen the designer in a secure context before requesting direct folder access.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "storage"
      ],
      "topicId": "storage"
    },
  {
      "code": "DESIGNER_PROFILE_FOLDER_UNSUPPORTED",
      "cause": "The browser is in a secure context but does not expose the directory-picker capability required by the direct folder adapter.",
      "whatToChange": "Use canonical import and export instead, or open the designer in a browser that supports the directory picker. Retrying in the same unsupported runtime does not add the capability.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "storage"
      ],
      "topicId": "storage"
    },
  {
      "code": "DESIGNER_PROFILE_FOLDER_PICKER_CANCELLED",
      "cause": "The directory picker rejected or threw before returning a folder handle, so the adapter retained the last valid folder and opened nothing.",
      "whatToChange": "Run the folder-open action again and complete the chooser by selecting a folder. No profile data change is required.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "storage"
      ],
      "topicId": "storage"
    },
  {
      "code": "DESIGNER_PROFILE_FOLDER_PERMISSION_DENIED",
      "cause": "The selected directory handle's read permission query or request did not return granted, or the permission call threw, so the adapter did not enumerate the folder.",
      "whatToChange": "Grant read permission to the selected profile folder and open it again; until permission is granted, the adapter keeps the last valid workspace.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "storage"
      ],
      "topicId": "storage"
    },
  {
      "code": "DESIGNER_PROFILE_FOLDER_MEMBER_INVALID",
      "cause": "The selected handle was not a directory, or a folder/save candidate contained a non-canonical, duplicate, malformed, or unsafe member instead of the closed profile-folder layout.",
      "whatToChange": "Choose a directory and remove or rename the reported invalid member so the candidate contains unique canonical paths only: designer.yaml at the root and files beneath rules, samples, or themes. Then open or save again.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "storage"
      ],
      "topicId": "storage"
    },
  {
      "code": "DESIGNER_PROFILE_FOLDER_MEMBER_MISSING",
      "cause": "Canonicalization completed its path checks but found no root designer.yaml, which is the required profile workspace member.",
      "whatToChange": "Add a readable designer.yaml at the folder root and retry the open or save. Repeating the candidate without that file cannot succeed.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "storage"
      ],
      "topicId": "storage"
    },
  {
      "code": "DESIGNER_PROFILE_FOLDER_READ_FAILED",
      "cause": "The adapter could not enumerate, stat, or read a canonical member, or save canonicalization could not take an owned Uint8Array copy of a candidate member.",
      "whatToChange": "Restore read access to the reported member and provide valid readable byte content, then reopen or retry the save. Keep the last valid workspace until the complete candidate can be read.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "storage"
      ],
      "topicId": "storage"
    },
  {
      "code": "DESIGNER_PROFILE_FOLDER_HASH_FAILED",
      "cause": "SHA-256 fingerprinting was unavailable, threw, or returned something other than a 32-byte ArrayBuffer for a canonical member, so the adapter could not build a trustworthy snapshot.",
      "whatToChange": "Reopen the folder when the configured SHA-256 digest is available and functioning. Editing the member content alone does not correct a missing or broken digest implementation.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "storage"
      ],
      "topicId": "storage"
    },
  {
      "code": "DESIGNER_PROFILE_FOLDER_STAGE_FAILED",
      "cause": "The save could not create a complete private stage: candidate preparation failed unexpectedly, the next folder revision or generated stage id was invalid, publication.stage threw, or the operation used a disposed save session. The published folder was not changed.",
      "whatToChange": "Retry save only in a live session with a valid stage id and advanceable revision after the staging port is available. If the session is disposed, open a new one; unchanged retry cannot fix an invalid or exhausted stage id/revision.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "storage"
      ],
      "topicId": "storage"
    },
  {
      "code": "DESIGNER_PROFILE_FOLDER_COMMIT_FAILED",
      "cause": "A complete staging record exists, but publication.commit threw and the implementation could not prove a successful publish; the candidate remains available through a recovery view.",
      "whatToChange": "Use the offered recovery action to revalidate and commit the staged candidate, or discard/reload it if it should not be published. Do not report the candidate as saved or start a blind replacement save.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "storage"
      ],
      "topicId": "storage"
    },
  {
      "code": "DESIGNER_PROFILE_FOLDER_RECOVERY_REQUIRED",
      "cause": "Inspection found one or more staging records that were prepared but are not proven to be the current published folder, including an interrupted save or an unexpected additional stage.",
      "whatToChange": "Resolve the offered recovery view explicitly: recover the selected stage only if reinspection still matches its expected published snapshot, or discard it or reload. A normal save remains blocked while unresolved staging exists.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "storage"
      ],
      "topicId": "storage"
    },
  {
      "code": "DESIGNER_PROFILE_FOLDER_RECOVERY_STALE",
      "cause": "The selected stage was absent or changed, no recovery selection remained, its expected snapshot no longer matched the published folder, its revision or rehashed candidate was invalid, reinspection moved before commit, or discard failed.",
      "whatToChange": "Reload the published folder and reselect a currently offered stage; recover only when that stage still matches the current published snapshot, otherwise discard the stale stage. Reusing the stale recovery selection is not valid.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "storage"
      ],
      "topicId": "storage"
    },
  {
      "code": "DESIGNER_PROFILE_FOLDER_CONFIRMATION_REQUIRED",
      "cause": "An overwrite resolution was requested without the single-use confirmation issued by the current conflict view.",
      "whatToChange": "Review the current conflict and repeat overwrite with that view's exact confirmation. Omitting confirmation never writes.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "storage"
      ],
      "topicId": "storage"
    },
  {
      "code": "DESIGNER_PROFILE_FOLDER_CONFIRMATION_INVALID",
      "cause": "The overwrite confirmation did not equal the current conflict token, no current conflict remained, or the one-shot token had already been consumed by an earlier resolution attempt.",
      "whatToChange": "Return to the current conflict, obtain its newly offered confirmation, and use that exact token once. Do not reuse a mismatched, expired, or spent token.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "storage"
      ],
      "topicId": "storage"
    },
  {
      "code": "DESIGNER_PROFILE_FOLDER_WRITE_PERMISSION_DENIED",
      "cause": "The browser write wrapper's readwrite permission query or request did not return granted, or the permission call threw, so it refused the save or write-bearing conflict/recovery action before invoking the atomic session.",
      "whatToChange": "Grant readwrite permission and repeat the pending save or resolution. If a conflict or recovery was already open, continue its preserved actions rather than starting over; reload remains a read-only action.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "storage"
      ],
      "topicId": "storage"
    },
  {
      "code": "DESIGNER_PROFILE_FOLDER_WRITE_UNSUPPORTED",
      "cause": "The browser save wrapper received a directory handle without getFileHandle, getDirectoryHandle or removeEntry, so it refused before staging or publication.",
      "whatToChange": "Use writable File System Access handles in a secure browser context, or provide a host-owned atomic publication port. Grant readwrite permission separately; permission does not supply missing methods.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "storage"
      ],
      "topicId": "storage"
    },
  {
      "code": "DESIGNER_PROFILE_FOLDER_SNAPSHOT_STALE",
      "cause": "The folder could not be authoritatively inspected or its revision/file-hash snapshot changed from the save baseline before staging or commit, including another change after an overwrite confirmation was issued.",
      "whatToChange": "Reload to adopt the current published folder, or review the conflict and use its current single-use overwrite confirmation. If the folder moves again, use the newly issued confirmation; no write is guaranteed.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "storage"
      ],
      "topicId": "storage"
    },
  {
      "code": "DESIGNER_BUNDLE_LIKELY_SECRET",
      "cause": "A complete export preview found a non-empty value below a field whose normalized name looks sensitive, or found a string matching a supported credential shape such as a bearer token, common API key, AWS access key, GitHub token, JWT, or private-key header. Profile-only and samples-only previews are not scanned for these findings.",
      "whatToChange": "Inspect the finding's memberPath, valuePath, and reason without exposing the value. Remove or replace an actual credential before sharing; if the value is intentionally included and is not a secret, explicitly acknowledge that exact current export preview before emission.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "import-export"
      ],
      "topicId": "import-export"
    },
  {
      "code": "DESIGNER_BUNDLE_SECRET_ACKNOWLEDGEMENT_REQUIRED",
      "cause": "emitExport was called for a current preview with one or more likely-secret findings but no acknowledgement was supplied.",
      "whatToChange": "After reviewing every finding, call acknowledgeExport with that exact current preview and pass the returned acknowledgement together with the same preview to emitExport. Prefer removing real credentials and generating a fresh preview rather than acknowledging them.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "import-export"
      ],
      "topicId": "import-export"
    },
  {
      "code": "DESIGNER_BUNDLE_SECRET_ACKNOWLEDGEMENT_MISMATCH",
      "cause": "The export preview is not an issued preview with its original contentDigest, or the supplied acknowledgement was not issued for that exact preview, active-state version, and digest. Reusing an acknowledgement from another preview or constructing either object cannot satisfy the identity checks.",
      "whatToChange": "Generate a preview from the same exchange session, leave its digest unchanged, acknowledge that exact preview after reviewing its findings, and pass both exact returned objects to emitExport. Do not clone, reconstruct, edit, or mix preview and acknowledgement objects.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "import-export"
      ],
      "topicId": "import-export"
    },
  {
      "code": "DESIGNER_BUNDLE_SECRET_ACKNOWLEDGEMENT_STALE",
      "cause": "The active profile/sample bundle state changed after previewExport issued the supplied preview, so its recorded active-state version no longer equals the session's current version.",
      "whatToChange": "Discard the stale preview and acknowledgement, preview the current active state again, review its findings, obtain a new acknowledgement when required, and emit using those new objects.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "import-export"
      ],
      "topicId": "import-export"
    },
  {
      "code": "DESIGNER_BUNDLE_MALFORMED",
      "cause": "The import source is not a copyable Uint8Array, the configured decoder throws or returns non-inert data, or the decoded envelope is not an ordinary record with exactly schemaVersion, kind, and members and exact member records containing path, section, and value. A non-safe-integer schemaVersion, unknown kind, non-array members, accessors, or malformed member fields also produces this refusal.",
      "whatToChange": "Use intact bytes produced for the same container codec and restore the exact inert envelope shape. Set schemaVersion to a safe integer, kind to profile-only, samples-only, or complete, members to an array, and every member to enumerable data properties path, section, and value. If compatible artifacts consistently fail decoding, repair the configured decoder before retrying; editing bundle content cannot fix a broken codec.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "import-export"
      ],
      "topicId": "import-export"
    },
  {
      "code": "DESIGNER_BUNDLE_VERSION_UNSUPPORTED",
      "cause": "The decoded bundle declares a safe-integer schemaVersion other than the only implemented bundle schema version, 1.",
      "whatToChange": "Provide a bundle with schemaVersion 1, normally by exporting it with a compatible current producer. The bundle importer implements no migration for another bundle schema version, so retrying the unchanged artifact is not valid; it must be converted or re-exported outside this import attempt.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "import-export"
      ],
      "topicId": "import-export"
    },
  {
      "code": "DESIGNER_BUNDLE_MEMBER_PATH_UNSAFE",
      "cause": "A member does not have the one admitted path/section pairing: designer.yaml with section profile, or samples/<id>.yaml with section sample and a safe canonical ID. Sample IDs must be nonblank trimmed NFC text without slashes, backslashes, NUL/control/format characters, credential-shaped text, dot identities, lone surrogates, or overlong text.",
      "whatToChange": "Use designer.yaml only for the profile member. Put each sample under exactly samples/<sample-id>.yaml with section sample and choose an admitted sample ID; do not use absolute paths, traversal segments, nested sample paths, alternate extensions, or a mismatched section.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "import-export"
      ],
      "topicId": "import-export"
    },
  {
      "code": "DESIGNER_BUNDLE_PROFILE_MEMBER_MISSING",
      "cause": "A profile-only or complete bundle contains no canonical designer.yaml profile member. Samples-only bundles do not require one.",
      "whatToChange": "Add exactly one member with path designer.yaml, section profile, and a valid portable profile value, or declare samples-only when the bundle intentionally contains no profile.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "import-export"
      ],
      "topicId": "import-export"
    },
  {
      "code": "DESIGNER_BUNDLE_MEMBER_DUPLICATE",
      "cause": "Two or more decoded members have the same canonical path, leaving more than one value for one bundle identity.",
      "whatToChange": "Keep exactly one member for each path, including at most one designer.yaml and one samples/<id>.yaml per sample ID. Rename a genuinely distinct sample with a new safe ID and update its internal identity, or remove the duplicate.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "import-export"
      ],
      "topicId": "import-export"
    },
  {
      "code": "DESIGNER_BUNDLE_PROFILE_INVALID",
      "cause": "The designer.yaml member could not be cloned and admitted as inert profile data, exported/prepared through the canonical profile YAML boundary, or validated as a DesignerProfile. The bundle diagnostic's safeDetails may carry the underlying profileCode and diagnosticIndex.",
      "whatToChange": "Correct designer.yaml according to each underlying profileCode and its profile diagnostic path, including portability, schema, size, theme, and rule failures, then prepare the bundle again. Keep the member as inert portable data rather than compiled objects, functions, handles, or host state.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "import-export"
      ],
      "topicId": "import-export"
    },
  {
      "code": "DESIGNER_BUNDLE_IMPORT_PREVIEW_INVALID",
      "cause": "activateImport received a preview that was not issued by this exchange session for its current active-state version, or activation could not atomically apply the canonical profile preview and bounded sections. Forged, copied, modified, cross-session, and stale previews are refused while retaining the active state.",
      "whatToChange": "Call prepareImport in the same exchange session, require an ok result, and pass its exact preview object unchanged to activateImport before any other import changes active state. If atomic activation still fails, discard that preview and correct the underlying session/profile integration before preparing a fresh one; retrying the same rejected preview is not valid.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "import-export"
      ],
      "topicId": "import-export"
    },
  {
      "code": "DESIGNER_BUNDLE_EXPORT_PREVIEW_INVALID",
      "cause": "emitExport could not read its request as an ordinary record with an enumerable data property named preview, for example because the request is missing, malformed, accessor-backed, or has no preview property. An ordinary but unissued preview reaches the separate acknowledgement-mismatch diagnostic instead.",
      "whatToChange": "Pass an ordinary object whose preview data property is the exact object returned by this session's previewExport; include the acknowledgement data property only when required. Do not pass an accessor, omit preview, or wrap the preview under another field.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "import-export"
      ],
      "topicId": "import-export"
    },
  {
      "code": "DESIGNER_BUNDLE_CODEC_FAILED",
      "cause": "The configured container codec's encode method threw while encoding the already validated canonical envelope, or returned a value that is not a copyable intrinsic Uint8Array.",
      "whatToChange": "Repair or replace the host-supplied codec so encode accepts the canonical envelope and deterministically returns a real Uint8Array. Changing bundle content or blindly retrying cannot correct a codec that throws or returns the wrong type; retry export only after the codec implementation or configuration is fixed.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "import-export"
      ],
      "topicId": "import-export"
    },
  {
      "code": "DESIGNER_BUNDLE_SAMPLE_INVALID",
      "cause": "A sample member is not an exact inert {design,id,workflow} record, its ID is unsafe or differs from samples/<id>.yaml, its workflow identity/name or nested ownership is invalid, its design workflowPath does not match the resolved workflow path, or it contains forbidden runtime fields or raw markup/style text.",
      "whatToChange": "At each samples/<id>.yaml member, keep exactly design, id, and workflow; make id equal the safe filename ID and the resolved workflow identity, give every workflow a nonblank name and unambiguous nested owner, align design.workflowPath with that workflow, and remove callbacks, components, code/style/markup fields and raw HTML, script, or style content.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "import-export"
      ],
      "topicId": "import-export"
    },
  {
      "code": "DESIGNER_BUNDLE_STATE_LIMIT_EXCEEDED",
      "cause": "After replacing the sections selected by the bundle kind and retaining the other active sections, the prospective combined state fails the inert-data boundary: more than 50,000 total values, depth greater than 64, an overlong or lone-surrogate string/key, a non-finite number, a non-data/accessor property, or another non-JSON value.",
      "whatToChange": "Reduce or flatten the imported profile/samples and remove invalid non-inert values so the merged active state stays within 50,000 values and depth 64 with bounded valid-Unicode strings/keys and finite JSON numbers. Account for the active section retained by profile-only or samples-only imports, not just the incoming section.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "import-export"
      ],
      "topicId": "import-export"
    },
  {
      "code": "DESIGNER_BUNDLE_KIND_MEMBERS_INVALID",
      "cause": "The declared bundle kind and admitted members disagree: samples-only contains designer.yaml, profile-only contains any sample member, or the bundle contains more than one profile member. Missing required profiles and duplicate paths may also be reported separately before import stops.",
      "whatToChange": "For profile-only, include exactly one designer.yaml and no samples; for samples-only, include only samples/<id>.yaml members; for complete, include exactly one designer.yaml plus zero or more sample members. Remove extra profile members and resolve any duplicate-path diagnostic as well.",
      "authorities": [
        "bwd://docs/diagnostics-reference",
        "bwd://topic/" + "import-export"
      ],
      "topicId": "import-export"
    }
] as const satisfies readonly ReviewedTroubleshootingGuidance[];

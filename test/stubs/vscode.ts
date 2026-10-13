/**
 * Minimal `vscode` stub — only what the asset adapters actually touch.
 *
 * `FileType` mirrors the real API exactly, including that it is a BITMASK:
 * a symlinked directory is `Directory | SymbolicLink` (66), not `Directory`.
 * The stub must keep that property or it would hide the very bug it exists to
 * catch.
 */

export const FileType = {
  Unknown: 0,
  File: 1,
  Directory: 2,
  SymbolicLink: 64,
} as const;

/**
 * A `Uri` that keeps the parts the real one keeps.
 *
 * The first version dropped the authority, so `parse` ∘ `toString` was not the
 * identity: `vscode-vfs://github/owner/repo` came back as
 * `vscode-vfs:///owner/repo`. Since the whole install path is URI-string based
 * and the test sink keyed writes by `path` alone, that loss was invisible to
 * every assertion — a stub more forgiving than the editor is worse than no stub.
 */
export class Uri {
  private constructor(
    readonly scheme: string,
    readonly authority: string,
    readonly path: string,
    readonly query: string,
    readonly fragment: string,
  ) {}

  static parse(value: string): Uri {
    const m =
      /^([a-zA-Z][a-zA-Z0-9+.-]*):(\/\/([^/?#]*))?([^?#]*)(\?([^#]*))?(#(.*))?$/.exec(
        value,
      );
    if (m === null) return new Uri('file', '', value, '', '');
    return new Uri(m[1]!, m[3] ?? '', m[4] ?? '', m[6] ?? '', m[8] ?? '');
  }

  static file(path: string): Uri {
    return new Uri('file', '', path, '', '');
  }

  static joinPath(base: Uri, ...segments: string[]): Uri {
    const tail = segments.filter((s) => s !== '');
    const path = [base.path.replace(/\/$/, ''), ...tail].join('/');
    return new Uri(
      base.scheme,
      base.authority,
      path,
      base.query,
      base.fragment,
    );
  }

  get fsPath(): string {
    return this.path;
  }

  /**
   * @param skipEncoding  the real API percent-encodes aggressively unless this is
   *   set, and documents the encoded form as unfit for display. Modelling the
   *   parameter is what lets a test catch a `file:///c%3A/...` toast.
   */
  toString(skipEncoding = false): string {
    const encodedPath = skipEncoding
      ? this.path
      : this.path
          .split('/')
          .map((seg) => encodeURIComponent(seg).replace(/%2F/gi, '/'))
          .join('/');
    const authority =
      this.authority === '' && this.scheme === 'file' ? '' : this.authority;
    const prefix = `${this.scheme}://${authority}`;
    const query = this.query === '' ? '' : `?${this.query}`;
    const fragment = this.fragment === '' ? '' : `#${this.fragment}`;
    return `${prefix}${encodedPath}${query}${fragment}`;
  }
}

type Entry = [string, number];

/** Matches the real `Disposable`, including the `from` aggregator the wiring uses. */
export class Disposable {
  constructor(private readonly callOnDispose: () => void) {}
  dispose(): void {
    this.callOnDispose();
  }
  static from(...items: { dispose(): unknown }[]): Disposable {
    return new Disposable(() => {
      for (const item of items) item.dispose();
    });
  }
}

type Handler<T> = (value: T) => unknown;
export const __emitters = {
  activeEditor: [] as Handler<unknown>[],
  workspaceFolders: [] as Handler<{ added: unknown[]; removed: unknown[] }>[],
  fileCreate: [] as Handler<Uri>[],
  fileChange: [] as Handler<Uri>[],
  fileDelete: [] as Handler<Uri>[],
  /**
   * Text-document events (Phase 2 Story 1.0).
   *
   * Tier 2's whole premise is that the graph reflects the BUFFER rather than the disk, so a stub
   * without these could only ever exercise the saved-file path — the one case the design is not
   * about.
   */
  changeTextDocument: [] as Handler<unknown>[],
  saveTextDocument: [] as Handler<unknown>[],
  /**
   * Selection changes (Phase 3 Story 1.2).
   *
   * The action surfaces publish a context key as the caret moves, and `contributes.menus` gates on
   * that key. Without this emitter the only testable state would be the one the key had at
   * activation — which is the one state the story is not about.
   */
  selection: [] as Handler<unknown>[],
  openTextDocument: [] as Handler<unknown>[],
  /**
   * Workspace trust GRANTED (Story 4.3, 2026-10-01).
   *
   * The real `onDidGrantWorkspaceTrust` fires once, after `workspace.isTrusted` has already flipped
   * to `true`; there is no revoke event, because the editor reloads the window instead. Modelled as
   * its own emitter rather than fired from `__setWorkspaceTrust` so a test can set the fact and emit
   * the event in that order — a stub that bundled the two could not express a host that is trusted
   * from the start, which is the default.
   */
  grantWorkspaceTrust: [] as Handler<void>[],
};
const subscribe =
  <T>(list: Handler<T>[]) =>
  (handler: Handler<T>) => {
    list.push(handler);
    return {
      dispose: () => {
        const i = list.indexOf(handler);
        if (i >= 0) list.splice(i, 1);
      },
    };
  };

/**
 * A scoped glob, as the real API models it: a base folder plus a pattern.
 *
 * The stub keeps both, because the index globs PER WORKSPACE FOLDER and a stub that ignored the
 * base would make a multi-root test pass while the real thing returned another folder's files.
 */
export class RelativePattern {
  readonly baseUri: Uri;
  constructor(
    base: Uri | string,
    readonly pattern: string,
  ) {
    this.baseUri = typeof base === 'string' ? Uri.file(base) : base;
  }
}

/** Adds a file to its parent's listing, but only when the stub itself created that parent. */
function __listEntry(path: string, type: number = FileType.File): void {
  const cut = path.lastIndexOf('/');
  if (cut <= 0) return;
  const parent = path.slice(0, cut);
  if (!state.synthesizedDirs.has(parent)) return;
  const name = path.slice(cut + 1);
  const listing = state.dirs.get(parent) ?? [];
  if (!listing.some(([entry]) => entry === name)) {
    state.dirs.set(parent, [...listing, [name, type]]);
  }
}

function __unlistEntry(path: string): void {
  const cut = path.lastIndexOf('/');
  if (cut <= 0) return;
  const parent = path.slice(0, cut);
  if (!state.synthesizedDirs.has(parent)) return;
  const name = path.slice(cut + 1);
  const listing = state.dirs.get(parent);
  if (listing !== undefined) {
    state.dirs.set(parent, listing.filter(([entry]) => entry !== name));
  }
}

/** An in-memory `workspace.fs`, wired per test via `__setFs`. */
export const workspace = {
  fs: {
    // Throws like the real API when the directory is absent. Returning an empty
    // array made a missing bundle look like "nothing to install" — a cheerful
    // success that even wrote a manifest.
    readDirectory: async (uri: Uri): Promise<Entry[]> => {
      const found = state.dirs.get(uri.path);
      if (found === undefined) throw new Error(`FileNotFound: ${uri.path}`);
      return found;
    },
    createDirectory: async (uri: Uri): Promise<void> => {
      state.createdDirs.push(uri.path);
      /**
       * A created directory becomes LISTABLE, and only a created one.
       *
       * ⛔ Deliberately scoped: before this, `createDirectory` recorded a name and nothing else, so a
       * write-then-read-back round trip — stage a file, list the stage directory, commit it — could
       * not be expressed at all, and the atomic-save port's whole contract is that round trip. Only
       * directories this stub itself synthesized are tracked (`synthesizedDirs`), and only those get
       * their listings updated by `writeFile`/`delete`, so a directory a test declared through
       * `__setFs` keeps exactly the listing that test gave it. No previously passing assertion can
       * see a difference.
       */
      if (!state.dirs.has(uri.path)) state.dirs.set(uri.path, []);
      state.synthesizedDirs.add(uri.path);
      // A nested directory appears in its parent's listing, exactly as a written file does. Without
      // this, `createDirectory(a/b)` left `a` claiming to be empty, so a reader walking the tree
      // could never reach `b` — and a stub more forgiving than the editor is worse than no stub.
      __listEntry(uri.path, FileType.Directory);
    },
    delete: async (
      uri: Uri,
      _options?: { useTrash?: boolean; recursive?: boolean },
    ): Promise<void> => {
      if (state.removeError !== undefined) throw new Error(state.removeError);
      state.written.delete(uri.path);
      state.files.delete(uri.path);
      /**
       * `recursive` REMOVES THE SUBTREE, as the real API does.
       *
       * ⛔ It used to be ignored entirely: children stayed in `state.files` and the directory stayed
       * stat-able, so an atomic-save unwind that failed to clean its staging directory passed here
       * while leaving real garbage in a real workspace. That matters more now that Epic 2's
       * publication ports write canonical members THROUGH to the folder — a stale stage or a
       * surviving private directory is no longer inert.
       */
      if (_options?.recursive === true) {
        const prefix = `${uri.path}/`;
        for (const key of [...state.files.keys()]) {
          if (key.startsWith(prefix)) state.files.delete(key);
        }
        for (const key of [...state.written.keys()]) {
          if (key.startsWith(prefix)) state.written.delete(key);
        }
        for (const key of [...state.dirs.keys()]) {
          if (key === uri.path || key.startsWith(prefix)) {
            state.dirs.delete(key);
            state.synthesizedDirs.delete(key);
          }
        }
      }
      __unlistEntry(uri.path);
      state.removed.push(uri.path);
    },
    stat: async (uri: Uri): Promise<{ type: number; size: number }> => {
      if (state.fsDelayMs > 0)
        await new Promise((r) => setTimeout(r, state.fsDelayMs));
      const found = state.files.get(uri.path);
      if (found === undefined) {
        // DIRECTORIES ARE STATTABLE, as they are in the editor. This branch used to throw, so a
        // reader that legitimately asks "is this root a directory?" — `createWorkspaceFsProfileFolderAdapter`
        // does, first thing — could only ever be told the folder does not exist. Files still win
        // the lookup, so no previously passing assertion changes: `stat` answered `{type: 1}` for
        // every path in `state.files` before and still does.
        if (state.dirs.has(uri.path)) return { type: FileType.Directory, size: 0 };
        throw new Error(`FileNotFound: ${uri.path}`);
      }
      return { type: 1, size: found.length };
    },
    /**
     * The editor's per-SCHEME writability probe.
     *
     * `boolean | undefined`, exactly as the real API: `undefined` means the scheme is unknown to the
     * host, which is NOT a refusal. A stub that answered `false` for anything unregistered would let
     * a truthiness test in a caller pass here and mark real writable workspaces read-only.
     */
    isWritableFileSystem: (scheme: string): boolean | undefined =>
      state.writableSchemes.has(scheme) ? state.writableSchemes.get(scheme) : undefined,
    readFile: async (uri: Uri): Promise<Uint8Array> => {
      const found = state.files.get(uri.path);
      if (found === undefined) throw new Error(`ENOENT: ${uri.path}`);
      return new TextEncoder().encode(found);
    },
    writeFile: async (uri: Uri, bytes: Uint8Array): Promise<void> => {
      state.writeCount += 1;
      if (
        state.writeError !== undefined &&
        state.writeCount > state.writeFailAfter
      ) {
        throw new Error(state.writeError);
      }
      const text = new TextDecoder().decode(bytes);
      state.written.set(uri.path, text);
      __listEntry(uri.path);
      // READABLE afterwards. Recording the write without making it visible to `readFile` let a
      // create-then-append sequence pass while every later call re-took the "file does not exist" branch
      // and overwrote what the previous one wrote — nine writes leaving one key.
      state.files.set(uri.path, text);
    },
  },
  workspaceFolders: undefined as
    { uri: Uri; name: string; index: number }[] | undefined,
  /** Workspace trust. Defaults to trusted, which is what an ordinary local workspace is. */
  isTrusted: true,
  /** Finds files by glob. Only the marker discovery uses it, so a simple suffix match suffices. */
  findFiles: async (
    include: string | RelativePattern,
    exclude?: string,
  ): Promise<Uri[]> => {
    // The EXCLUDE is honoured, and recorded. It was ignored, which meant nothing could tell whether a
    // caller passed one — and passing one is the difference between traversing 277,007 files and 73,697
    // on the reported workspace. An ignored exclude also hides the opposite mistake: a pattern so broad
    // it excludes the project itself would have looked fine here and found nothing in the editor.
    state.findFileExcludes.push(exclude);
    if (state.findFilesError !== undefined) {
      throw new Error(state.findFilesError);
    }
    const pattern = typeof include === 'string' ? include : include.pattern;
    const base = typeof include === 'string' ? undefined : include.baseUri.path;
    // The trailing name may itself be a GLOB. `**/main.yaml` was the only shape any caller used
    // until Tier 2's worklist resolution asked for `**/*.yaml`, and a literal `endsWith('/*.yaml')`
    // silently matched nothing — a build that resolved an empty worklist and reported success.
    const name = pattern.replace(/^\*\*\//, '');
    /**
     * A BRACE alternation throws rather than matching nothing — the same discipline the exclude below has.
     *
     * `{` and `}` are in the escape class above, so `**​/*.{yaml,yml}` compiled to a regex looking for a
     * literal `.{yaml,yml}` suffix and matched no file in the workspace. A caller reading its own code saw a
     * valid VS Code glob; the stub said "no files" and the feature shipped empty (the connector tree, 2026-08-20).
     * A stub that quietly answers nothing cannot tell a correct pattern from an unmodelled one.
     */
    if (/[{}]/.test(name)) {
      throw new Error(
        `stub findFiles: unmodelled brace pattern ${JSON.stringify(pattern)}. ` +
          'Pass one pattern per extension, or extend the stub — it must not silently match nothing.',
      );
    }
    const nameRe = new RegExp(
      `(^|/)${name.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*')}$`,
    );
    // `**/{a,b}/**` is the only exclude shape this extension builds, so that is the shape modelled —
    // faithfully rather than generally, and it fails loudly on anything else instead of quietly
    // matching nothing.
    const excluded = (path: string): boolean => {
      if (!exclude) return false;
      // Both shapes the codebase passes: `**​/{a,b}/**` from the reader, and `**​/name/**` from the
      // IntelliSense installer. Anything else throws rather than silently excluding nothing — a stub
      // that quietly ignores an exclude cannot tell a correct one from a missing one.
      const many = /^\*\*\/\{([^}]+)\}\/\*\*$/.exec(exclude);
      const one = /^\*\*\/([^*{}/]+)\/\*\*$/.exec(exclude);
      const segments = many ? many[1]!.split(',') : one ? [one[1]!] : undefined;
      if (!segments) {
        throw new Error(
          `stub findFiles: unmodelled exclude pattern ${JSON.stringify(exclude)}. ` +
            'Extend the stub rather than letting it silently exclude nothing.',
        );
      }
      return segments.some((segment) =>
        path.split('/').includes(segment.trim()),
      );
    };

    return state.workspaceFiles
      .filter((p) => nameRe.test(p))
      .filter(
        (p) => base === undefined || p === base || p.startsWith(`${base}/`),
      )
      .filter((p) => !excluded(p))
      .map(Uri.file);
  },
  createFileSystemWatcher: (_glob: string | RelativePattern) => ({
    onDidCreate: subscribe(__emitters.fileCreate),
    onDidChange: subscribe(__emitters.fileChange),
    onDidDelete: subscribe(__emitters.fileDelete),
    dispose: () => {},
  }),
  onDidChangeWorkspaceFolders: subscribe(__emitters.workspaceFolders),
  onDidGrantWorkspaceTrust: subscribe(__emitters.grantWorkspaceTrust),
  /**
   * Open documents, each with a VERSION — which is what makes AD-7a testable.
   *
   * The index asks the host for a document's version to build its watermark. Phase 1's review found
   * the watermark empty in every non-test build because nothing supplied that lookup, so a stub with
   * no versions would reproduce the blind spot rather than catch it.
   */
  textDocuments: [] as { uri: Uri; version: number; getText(): string }[],
  onDidChangeTextDocument: subscribe(__emitters.changeTextDocument),
  // A SAVE, distinct from a buffer edit: `tier2Awareness` flushes its coalescing timer on one rather than making
  // the developer wait out a debounce that exists only to absorb typing.
  onDidSaveTextDocument: subscribe(__emitters.saveTextDocument),
  onDidOpenTextDocument: subscribe(__emitters.openTextDocument),
  /**
   * Returns the DOCUMENT, as the real API does.
   *
   * It returned the `Uri` before, which is enough for a caller that only wants the path and silently
   * wrong for one that reads the text — the mistake would surface as `lineAt is not a function` in a
   * real editor and not at all in a test.
   */
  openTextDocument: async (uri: Uri) => {
    const key = uri.toString();
    const found = workspace.textDocuments.find((d) => d.uri.toString() === key);
    if (found) return found;
    // REJECTS for a file that is not there, as the real API does (Phase 4 Epic 2 close review).
    //
    // It used to hand back an empty document instead, which made every "open a file that has since been
    // deleted" path untestable — and one such path was shipping an unhandled promise rejection inside a
    // webview message listener, so the click did nothing with no explanation. A stub that cannot fail
    // cannot show a caller that does not handle failure.
    if (!state.files.has(uri.path)) {
      throw new Error(`cannot open ${uri.path}: file not found`);
    }
    const created = makeDocument(uri, state.files.get(uri.path)!);
    workspace.textDocuments.push(created);
    return created;
  },
  /**
   * Records rather than mutates.
   *
   * The point of Story 1.7 AC 4 is that the edit is a RANGE, and a stub that applied the change and
   * handed back new text would let a test assert the resulting document while saying nothing about
   * how it got there — a re-serialization would pass just as well.
   */
  applyEdit: async (
    edit: WorkspaceEdit,
    metadata?: { isRefactoring?: boolean },
  ) => {
    __recordApplyEdit(edit, metadata?.isRefactoring === true);
    // A refused edit is a real editor outcome — a read-only file, or a document that moved on. Modelled
    // because production has to REPORT it: an edit that fails silently leaves the developer believing
    // their value went in.
    if (state.applyEditFails) return false;
    // APPLIED, not merely recorded. Recording alone let any flow that writes more than once pass: the
    // second write re-planned against text the first had supposedly changed, and no test could see that
    // the keys collided at one offset. Story 2.3 writes up to nine in a row.
    __applyEditToDocuments(edit);
    return true;
  },
  getWorkspaceFolder: (uri: Uri) =>
    (workspace.workspaceFolders ?? []).find((f) =>
      uri.path.startsWith(f.uri.path),
    ),
  /**
   * A configuration section backed by an in-memory store.
   *
   * `update()` is what the command uses to write associations, because the editor
   * performs a surgical edit that preserves a developer's comments — something a
   * whole-file rewrite would destroy. The stub records the written value and the
   * target so a test can assert both.
   */
  getConfiguration: (section: string, _scope?: unknown) => ({
    // `get` returns the EFFECTIVE value — User layered under Workspace — exactly as the
    // real API does. Modelling that is what lets a test catch the bug where a developer's
    // global associations get copied into workspace settings.
    get: <T>(key: string): T | undefined => {
      const user = state.configUser.get(`${section}.${key}`);
      const workspace = state.config.get(`${section}.${key}`);
      if (user === undefined) return workspace as T | undefined;
      if (workspace === undefined) return user as T | undefined;
      return { ...(user as object), ...(workspace as object) } as T;
    },
    inspect: <T>(key: string) => ({
      key: `${section}.${key}`,
      globalValue: state.configUser.get(`${section}.${key}`) as T | undefined,
      workspaceValue: state.config.get(`${section}.${key}`) as T | undefined,
      workspaceFolderValue: undefined as T | undefined,
    }),
    update: async (key: string, value: unknown, target?: number) => {
      if (state.configError !== undefined) throw new Error(state.configError);
      state.config.set(`${section}.${key}`, value);
      state.configWrites.push({ key: `${section}.${key}`, value, target });
    },
  }),
};

export const ConfigurationTarget = {
  Global: 1,
  Workspace: 2,
  WorkspaceFolder: 3,
} as const;

export const ProgressLocation = {
  Notification: 15,
  Window: 10,
  SourceControl: 1,
} as const;

/** Records what the user was shown, so tests can assert on the actual messages. */
export enum StatusBarAlignment {
  Left = 1,
  Right = 2,
}

/** The status bar item, recorded so a test can read what a developer would see. */
export const statusBarItem = {
  text: '',
  tooltip: '' as string | undefined,
  command: '' as string | undefined,
  visible: false,
  show(): void {
    statusBarItem.visible = true;
  },
  hide(): void {
    statusBarItem.visible = false;
  },
  dispose(): void {},
};

/** Emitters the tests drive directly, standing in for the editor's events. */ export const window =
  {
    // `selection` is optional because most consumers only want the file. The ones that read the CARET
    // — the action surfaces — get it from `__setActiveCursor`, which supplies a real document too.
    activeTextEditor: undefined as
      | {
          document: { uri: Uri };
          selection?: { active: Position; start?: Position; end?: Position };
        }
      | undefined,
    /**
     * The editors currently on screen, with their visible line ranges (Phase 3 Story 3.3).
     *
     * Separate from `activeTextEditor` because a CodeLens provider reads the VIEWPORT, and the viewport is
     * a property of a visible editor rather than of the active one — a document can be visible in a split
     * without being active. Empty by default, which is the case the provider must handle by falling back
     * to the whole file.
     */
    visibleTextEditors: [] as {
      document: { uri: Uri };
      visibleRanges: Range[];
      /**
       * The caret, and the column the editor sits in — added 2026-08-06.
       *
       * A caller that moves the caret in an ALREADY-VISIBLE editor never calls `showTextDocument`, which is
       * the whole point of doing it that way: no column changes and no focus is stolen. With `selection` and
       * `revealRange` missing from this stub, that behaviour was untestable, and the version that stole the
       * preview's column passed every test.
       */
      selection?: Selection;
      viewColumn?: number;
      revealRange?: (range: Range, type?: number) => void;
      revealed?: { range: Range; type?: number }[];
    }[],
    createStatusBarItem: (
      _alignment?: StatusBarAlignment,
      _priority?: number,
    ) => statusBarItem,
    onDidChangeActiveTextEditor: subscribe(__emitters.activeEditor),
    onDidChangeTextEditorSelection: subscribe(__emitters.selection),
    /**
     * Records the items AND the options.
     *
     * The options are the point for Story 1.3: `matchOnDescription`/`matchOnDetail` are what make the
     * native filter read anything beyond the label, so a stub that discarded them would let a picker with
     * six unsearchable fields pass every test.
     */
    showQuickPick: async (
      items: { label: string; description?: string; detail?: string }[],
      options?: {
        matchOnDescription?: boolean;
        matchOnDetail?: boolean;
        title?: string;
        placeHolder?: string;
        canPickMany?: boolean;
      },
    ) => {
      state.quickPicks.push({ items, ...(options ? { options } : {}) });

      // The queue is consumed in call order, so a flow with several pickers can select differently in
      // each. `quickPickIndex` remains the fallback for the single-picker tests that predate it.
      const choice =
        state.quickPickChoices.length > 0
          ? state.quickPickChoices.shift()
          : state.quickPickIndex;
      if (choice === undefined) return undefined;

      // `canPickMany` changes the RETURN TYPE — an array, not an item. A stub that ignored it would hand
      // a multi-select caller one item and let a `.map` over the selection pass while the real API
      // returned an array.
      if (options?.canPickMany) {
        const indexes = Array.isArray(choice) ? choice : [choice];
        return indexes
          .map((index) => items[index])
          .filter((item) => item !== undefined);
      }
      if (Array.isArray(choice)) {
        throw new Error(
          'stub: several quick-pick indexes were selected, but the picker is not canPickMany',
        );
      }
      return items[choice];
    },
    showTextDocument: async (
      doc: unknown,
      options?: { selection?: Range | Selection; preserveFocus?: boolean },
    ) => {
      // A `TextDocument` carries `uri`; a `Uri` carries `path`. Both are accepted because the real API
      // accepts both, and reading only `path` recorded "[object Object]" for every document — which
      // went unnoticed while `openTextDocument` wrongly returned a Uri.
      const asDoc = doc as { uri?: { path?: string }; path?: string };
      const path = String(asDoc?.uri?.path ?? asDoc?.path ?? doc);
      state.openedDocuments.push(path);

      /**
       * A Uri argument is RESOLVED to a document, and REJECTS when there is no such file (2026-08-06).
       *
       * Two fidelity gaps, both found by callers moving from `openTextDocument(uri)` + `showTextDocument(doc)`
       * to the one-call URI overload:
       *
       *  * the real API cannot show a file that does not exist and rejects — this stub silently succeeded, so
       *    a "the file was deleted since the compose" branch became untestable the moment its caller stopped
       *    going through `openTextDocument`, which already rejects for exactly this reason;
       *  * the real editor's `.document` is a `TextDocument`, never the `Uri` it was called with. Echoing the
       *    argument back made `editor.document.uri` undefined for every URI-overload caller.
       *
       * So the two overloads now behave the same way, which is the only reason a caller may choose either.
       */
      const resolved =
        asDoc?.uri === undefined && asDoc?.path !== undefined
          ? await workspace.openTextDocument(doc as Uri)
          : doc;
      // Returns an EDITOR, not the document. The real API does, and a caller that sets `selection` on the
      // result — which is how a command puts the caret somewhere before triggering a search — would
      // otherwise mutate the document object and its intent would be untestable.
      const editor = {
        document: resolved,
        /**
         * The caret the CALLER asked for, recorded (Phase 4, 2026-08-06).
         *
         * The options argument was ignored entirely, so `selection` was always undefined and no test could
         * check where a reveal actually landed — "opens the file" passed while the caret sat at line 0 of a
         * 200-key `variables.yaml`. A stub that drops an argument makes the behaviour that argument controls
         * untestable, which is how the tree's variable rows came to open nothing at all without a failing
         * test to say so.
         */
        selection: (options?.selection ?? undefined) as Selection | undefined,
        revealed: [] as { range: Range; type?: number }[],
        revealRange(range: Range, type?: number) {
          editor.revealed.push({ range, type });
        },
      };
      state.shownEditors.push(editor);
      /**
       * A shown editor is a VISIBLE editor. The real API makes it so, and a stub that did not meant a second
       * reveal of the same file could not find the first — which is exactly the case a caret-move-in-place
       * depends on.
       */
      const shownUri = (resolved as { uri?: Uri })?.uri;
      if (shownUri) {
        const already = window.visibleTextEditors.findIndex(
          (e) => e.document.uri.toString() === shownUri.toString(),
        );
        const entry = {
          document: { uri: shownUri },
          visibleRanges: [] as Range[],
          selection: editor.selection,
          viewColumn: (options as { viewColumn?: number } | undefined)?.viewColumn ?? 1,
          revealed: [] as { range: Range; type?: number }[],
          revealRange(range: Range, type?: number) {
            this.revealed!.push({ range, type });
          },
        };
        if (already >= 0) window.visibleTextEditors[already] = entry;
        else window.visibleTextEditors.push(entry);
      }
      return editor;
    },
    createWebviewPanel: (
      viewType: string,
      title: string,
      /**
       * The real API takes a ViewColumn OR a `{viewColumn, preserveFocus}` bag.
       *
       * Recorded rather than ignored as of Story 3.7 AC-2: whether a preview takes focus is now a behaviour with a
       * decision behind it, and a stub that drops the bag would let either answer pass.
       */
      show?: number | { viewColumn?: number; preserveFocus?: boolean },
      options?: Record<string, unknown>,
    ): StubWebviewPanel => {
      const preserveFocus =
        typeof show === 'object' && show !== null ? show.preserveFocus === true : false;
      const messageListeners: ((message: unknown) => unknown)[] = [];
      const disposeListeners: (() => void)[] = [];
      const viewStateListeners: (() => void)[] = [];
      const panel: StubWebviewPanel = {
        viewType,
        title,
        preserveFocus,
        revealed: [],
        revealPreserveFocus: [],
        disposed: false,
        options: options ?? {},
        webview: {
          html: '',
          // The real value is an opaque origin; what matters is that the extension puts it in the CSP
          // rather than inventing one.
          cspSource: 'vscode-webview://stub',
          options: options ?? {},
          onDidReceiveMessage: (listener) => {
            messageListeners.push(listener);
            return new Disposable(() => {
              const at = messageListeners.indexOf(listener);
              if (at !== -1) messageListeners.splice(at, 1);
            });
          },
          postMessage: async () => true,
          asWebviewUri: (uri: Uri) => uri,
        },
        /**
         * `preserveFocus` is RECORDED, not dropped (Phase 4 Epic 2 close review).
         *
         * The stub used to take only the column, so a panel revealed WITH focus was indistinguishable
         * from one revealed without — and the defect that hid behind that is not cosmetic: taking focus
         * makes `activeTextEditor` undefined, and the context key the HexaSync commands are gated on is
         * published from it, so a panel that steals focus removes its own commands from the Command
         * Palette. A stub that cannot express the argument cannot catch that.
         */
        reveal: (column?: number, preserveFocus?: boolean) => {
          panel.revealed.push(column ?? ViewColumn.Active);
          panel.revealPreserveFocus.push(preserveFocus === true);
        },
        onDidDispose: (listener) => {
          disposeListeners.push(listener);
          return new Disposable(() => {});
        },
        onDidChangeViewState: (listener) => {
          viewStateListeners.push(listener);
          return new Disposable(() => {
            const at = viewStateListeners.indexOf(listener);
            if (at !== -1) viewStateListeners.splice(at, 1);
          });
        },
        /**
         * ACTIVE, because with more than one panel open "which one is the reader looking at" is a real
         * question and the extension answers it from this flag.
         *
         * Creating a panel activates it and deactivates the others, which is what VS Code does — a stub
         * where every panel reported `active: true` would let a "pins the one on screen" test pass while
         * the code pinned whichever was created first.
         */
        active: true,
        /** A new panel is on screen. `preview.ts` skips a refresh for a panel nobody is looking at. */
        visible: true,
        dispose: () => {
          panel.disposed = true;
          panel.visible = false;
          // NOT spliced out of `webviewPanels`: that list is the record of every panel CREATED, which is
          // what tests assert against — including `disposed` itself. Removing it here made an existing
          // close-from-the-page test read `undefined.disposed`.
          panel.active = false;
          for (const listener of [...disposeListeners]) listener();
        },
        __send: async (message: unknown) => {
          for (const listener of [...messageListeners]) await listener(message);
        },
        __activate: () => {
          for (const other of webviewPanels) {
            if (other === panel || other.disposed) continue;
            if (!other.active) continue;
            other.active = false;
            other.__fireViewState();
          }
          panel.active = true;
          panel.__fireViewState();
        },
        __fireViewState: () => {
          for (const listener of [...viewStateListeners]) listener();
        },
      };
      // A new panel takes focus, exactly as `createWebviewPanel` does.
      for (const other of webviewPanels) {
        if (other.disposed || !other.active) continue;
        other.active = false;
        other.__fireViewState();
      }
      webviewPanels.push(panel);
      panel.__fireViewState();
      return panel;
    },
    createOutputChannel: (_name: string) => outputChannel,
    /**
     * `showInputBox`, for the prompts that need only a value back (Story 2.7).
     *
     * Modelled properly rather than always resolving to `undefined`, which is what its absence amounted to:
     * every caller read that as "the developer dismissed the prompt" and did nothing, so a test could not tell
     * a working prompt from a missing one.
     *
     * Answers are queued by `__setInputAnswers`. A queued `undefined` is a DISMISSAL, which callers must tell
     * apart from an empty string — an empty value is legitimate, and the corpus is full of them.
     */
    showInputBox: async (options?: {
      title?: string;
      prompt?: string;
      value?: string;
      validateInput?: (
        value: string,
      ) => string | undefined | null | Promise<unknown>;
    }): Promise<string | undefined> => {
      state.inputBoxes.push({ ...(options ?? {}) });
      if (state.inputAnswers.length === 0) return undefined;
      const answer = state.inputAnswers.shift();
      // The real host will not accept a value its own `validateInput` rejects, so neither does this — a
      // command relying on validation to keep a bad value out would otherwise pass here and fail in the wild.
      if (answer !== undefined && options?.validateInput) {
        const problem = await options.validateInput(answer);
        if (typeof problem === 'string' && problem !== '') return undefined;
      }
      return answer;
    },
    createInputBox: (): StubInputBox => {
      const box = makeInputBox();
      inputBoxes.push(box);
      return box;
    },
    createQuickPick: <T>(): StubQuickPick<T> => {
      const pick = makeQuickPick<T>();
      quickPicks.push(pick as StubQuickPick<never>);
      return pick;
    },
    createTreeView: <T>(
      id: string,
      options: { treeDataProvider: StubTreeView<T>['provider'] },
    ): StubTreeView<T> => {
      const view: StubTreeView<T> = {
        id,
        provider: options.treeDataProvider,
        visible: true,
        disposed: false,
        refreshes: 0,
        selection: [],
        revealed: [],
        /**
         * Reveal, as the editor really performs it: by WALKING UP.
         *
         * `TreeView.reveal` does not take a path. It asks the provider for the element's parent, and that
         * one's parent, until it reaches a root — then expands back down. A provider with no `getParent`, or
         * one whose chain does not end at a row the root actually contains, has nothing revealed.
         *
         * Modelled rather than assumed, because the alternative is a stub that records the call and asserts
         * nothing about whether the editor could have honoured it: with `getParent` returning `undefined` for
         * every node, a recording stub reports a perfect reveal of a row VS Code would never have found.
         */
        async reveal(node, revealOptions) {
          const provider = options.treeDataProvider;
          let root = node;
          for (let hop = 0; hop < 64; hop += 1) {
            const parent = await provider.getParent?.(root);
            if (parent === undefined || parent === null) break;
            root = parent;
          }
          const roots = (await provider.getChildren()) ?? [];
          const idOf = async (candidate: T) =>
            (await provider.getTreeItem(candidate)).id;
          const reachable =
            roots.includes(root) ||
            (await Promise.all(roots.map(idOf))).includes(await idOf(root));
          // Unreachable: the editor expands nothing and selects nothing.
          if (!reachable) return;
          view.revealed.push({ node, options: revealOptions });
          // The editor SELECTS what it reveals unless told not to, and the extension reads that selection
          // back to decide whether a later reveal is redundant. A stub that recorded the call without
          // moving the selection would make that path untestable.
          if (revealOptions?.select !== false) view.selection = [node];
        },
        dispose() {
          (view as { disposed: boolean }).disposed = true;
        },
      };
      // Count refreshes, so "the tree updated" is something a test can assert rather than infer.
      options.treeDataProvider.onDidChangeTreeData?.(() => {
        (view as { refreshes: number }).refreshes += 1;
      });
      treeViews.push(view as unknown as StubTreeView<never>);
      return view;
    },
    showWorkspaceFolderPick: async (): Promise<
      { uri: Uri; name: string; index: number } | undefined
    > => {
      if (state.pickerError !== undefined) throw new Error(state.pickerError);
      return state.folderPick;
    },
    /**
     * The native file dialogs, modelled the way `showWorkspaceFolderPick` is: the OPTIONS are
     * recorded and the ANSWER comes from a queue a test sets.
     *
     * Recording the options is the point, not decoration — `filters` and `defaultUri` are the whole
     * of the "default the picker sensibly" claim, and a stub that dropped them would let a dialog
     * opened with no filter and no starting folder pass every test.
     *
     * ⛔ `undefined` IS A DISMISSAL, and it is the DEFAULT. A queue that answered with a file when a
     * test had not asked for one would make "cancelling writes nothing" unreachable, and a command
     * that forgot to handle cancellation would pass. `__failPicker` makes the dialog itself reject,
     * so "a throwing host is a dismissal, never implied consent" is testable too.
     */
    showOpenDialog: async (options?: {
      defaultUri?: { toString(): string };
      filters?: Record<string, readonly string[]>;
      canSelectMany?: boolean;
      canSelectFiles?: boolean;
      canSelectFolders?: boolean;
      openLabel?: string;
      title?: string;
    }): Promise<Uri[] | undefined> => {
      state.fileDialogs.push({ kind: 'open', options: { ...options } });
      if (state.pickerError !== undefined) throw new Error(state.pickerError);
      const answer = state.fileDialogAnswers.shift();
      if (answer === undefined) return undefined;
      return (Array.isArray(answer) ? answer : [answer]).map(__uriOf);
    },
    showSaveDialog: async (options?: {
      defaultUri?: { toString(): string };
      filters?: Record<string, readonly string[]>;
      saveLabel?: string;
      title?: string;
    }): Promise<Uri | undefined> => {
      state.fileDialogs.push({ kind: 'save', options: { ...options } });
      if (state.pickerError !== undefined) throw new Error(state.pickerError);
      const answer = state.fileDialogAnswers.shift();
      if (answer === undefined) return undefined;
      if (Array.isArray(answer)) {
        throw new Error('stub: a save dialog answers with ONE resource, not several');
      }
      return __uriOf(answer);
    },
    // Runs the task immediately: the progress UI is not the behaviour under test,
    // but the task must still be invoked exactly as the real API would.
    // Passes a real progress reporter and token, as the API does. Dropping them
    // meant a command could claim to report progress while reporting none.
    withProgress: async <T>(
      _options: unknown,
      task: (
        progress: {
          report: (value: { message?: string; increment?: number }) => void;
        },
        token: {
          isCancellationRequested: boolean;
          onCancellationRequested: () => void;
        },
      ) => Promise<T>,
    ): Promise<T> => {
      state.progressShown += 1;
      return task(
        { report: (value) => void state.progressReports.push(value) },
        { isCancellationRequested: false, onCancellationRequested: () => {} },
      );
    },
    /**
     * The transient status-bar note.
     *
     * Returns a `Disposable`, as the real one does — a caller that holds it and disposes it later would
     * otherwise crash on a stub that returned nothing.
     */
    setStatusBarMessage: (message: string, _hideAfter?: number): Disposable => {
      state.statusMessages.push(message);
      return new Disposable(() => {});
    },
    showInformationMessage: async (message: string, ...items: string[]) => {
      state.info.push(message);
      if (state.uiError !== undefined) throw new Error(state.uiError);
      // Returns a real choice when a test asks for one, so the action branches are
      // reachable instead of dead.
      return state.clickAction !== undefined &&
        items.includes(state.clickAction)
        ? state.clickAction
        : undefined;
    },
    showWarningMessage: async (message: string, ...rest: unknown[]) => {
      // The real signature accepts an options object before the items, which is how a modal is
      // requested. Modelling it matters: the update flow uses `{ modal: true }`, and a stub that
      // treated it as an item would silently offer a wrong choice list.
      const items = rest.filter((r): r is string => typeof r === 'string');
      state.warnings.push(message);
      if (state.uiError !== undefined) throw new Error(state.uiError);
      return state.clickAction !== undefined &&
        items.includes(state.clickAction)
        ? state.clickAction
        : undefined;
    },
    showErrorMessage: async (message: string, ...items: string[]) => {
      state.errors.push(message);
      if (state.uiError !== undefined) throw new Error(state.uiError);
      // Returns a real choice when a test asks for one, so the action branches are
      // reachable instead of dead.
      return state.clickAction !== undefined &&
        items.includes(state.clickAction)
        ? state.clickAction
        : undefined;
    },
  };

/**
 * Which kind of window the extension host is attached to.
 *
 * Modelled because its ABSENCE could pass for a correct answer: code that reads
 * `env.uiKind === UIKind.Web` sees `undefined === undefined` when neither exists and concludes
 * "desktop" in every host, including a browser one. `__setUiKind(UIKind.Web)` puts the other branch
 * back so both are exercised.
 */
export const UIKind = { Desktop: 1, Web: 2 } as const;

/** The host clipboard. `readText` answers what was last written, so a round trip is observable. */
export const env = {
  uiKind: UIKind.Desktop as (typeof UIKind)[keyof typeof UIKind],
  clipboard: {
    writeText: async (text: string) => void state.clipboard.push(text),
    readText: async () => state.clipboard[state.clipboard.length - 1] ?? '',
  },
  /** Recorded, not opened — a test asserting a `mailto:` must be able to read the URI that was handed out. */
  openExternal: async (uri: { toString(): string }) => {
    state.opened.push(uri.toString());
    return true;
  },
  /**
   * URI forwarding, and the ONE thing that makes "the forwarded URI is opaque" observable.
   *
   * ⛔ It deliberately does NOT echo its input. A stub that returned the loopback URI unchanged
   * would let an implementation that parses the result, compares its authority to `127.0.0.1`, or
   * rebuilds it from the port pass every test here and fail in the only host this exists for —
   * Coder and Remote-SSH, where the real `asExternalUri` answers a PUBLIC https authority on a
   * different port. So this answers `https://<opaque>.forwarded.test`, keeping path, query and
   * fragment (the real API forwards those, which is what carries the bootstrap token).
   */
  asExternalUri: async (uri: Uri) => {
    state.externalised.push(uri.toString());
    const query = uri.query === '' ? '' : `?${uri.query}`;
    const fragment = uri.fragment === '' ? '' : `#${uri.fragment}`;
    return Uri.parse(`https://opaque-9f21.forwarded.test${uri.path}${query}${fragment}`);
  },
};

const outputChannel = {
  appendLine: (line: string) => void state.log.push(line),
  show: (_preserveFocus?: boolean) => {},
  dispose: () => {},
};

/**
 * The language-model tool API (`vscode.lm`), for Story 7.6's editor-hosted agent tools.
 *
 * ⛔ Modelled because its ABSENCE was passing for a test. `test/agentTools.spec.ts` asserted
 * `expect(registered).toEqual([])` — the correct degradation on an old host — and called that parity, so the
 * `for (const tool of AGENT_TOOLS)` registration loop was entered by nothing, in any test, ever. The same absence
 * held in a real editor for a different reason (no `languageModelTools` contribution point), so the feature
 * registered no tools anywhere and every test was green.
 *
 * `__setLm(false)` puts the old-host path back, so both branches are exercised rather than one asserted twice.
 */
/**
 * The two result classes the stable API requires.
 *
 * ⛔ These are CLASSES, not shapes. The defect they exist to catch returned a structural object
 * `{ content: [{ value }] }`, which a shape-typed double accepts and a real host rejects with
 * `Unknown LanguageModelToolResult part type`. Modelling them structurally is what let the double agree with the
 * implementation instead of with the host, so `test/agentTools.spec.ts` asserts `instanceof` against these.
 */
export class LanguageModelTextPart {
  constructor(public readonly value: string) {}
}

export class LanguageModelToolResult {
  constructor(public readonly content: readonly LanguageModelTextPart[]) {}
}

let lmSupported = true;
export const __lmRegistered: { name: string; impl: LmToolImpl }[] = [];
interface LmToolImpl {
  invoke: (options: { input?: Record<string, unknown> }) => Promise<LanguageModelToolResult>;
}
export const lm = {
  registerTool: ((name: string, impl: LmToolImpl) => {
    if (!lmSupported) throw new Error('unreachable — registerTool is undefined on an unsupported host');
    __lmRegistered.push({ name, impl });
    return { dispose: () => {} };
  }) as unknown,
  registerMcpServerDefinitionProvider: ((id: string, provider: StubMcpProvider['provider']) => {
    if (!mcpApi) throw new Error('unreachable — the MCP API is undefined on an unsupported host');
    if (mcpThrows !== undefined) throw new Error(mcpThrows);
    __mcpProviders.push({ id, provider });
    return { dispose: () => {} };
  }) as unknown,
};
/**
 * The MCP provider API (`vscode.lm.registerMcpServerDefinitionProvider`, VS Code 1.101+).
 *
 * ⛔ Modelled for the same reason `registerTool` was: its ABSENCE would otherwise pass for a test. A stub that
 * simply lacks the method sends `registerMcpProvider` straight down its degradation branch, where asserting
 * "no server offered" reads like a passing parity test and proves nothing about the server that SHOULD be offered.
 * `__setMcpApi(false)` puts the old-host path back so both branches are exercised on purpose.
 */
export class McpStdioServerDefinition {
  constructor(
    public readonly label: string,
    public readonly command: string,
    public readonly args: readonly string[] = [],
    public readonly env: Record<string, string> = {},
    public readonly version?: string,
  ) {}
}

export interface StubMcpProvider {
  readonly id: string;
  readonly provider: {
    onDidChangeMcpServerDefinitions?: unknown;
    provideMcpServerDefinitions: () => Promise<McpStdioServerDefinition[]>;
  };
}

export const __mcpProviders: StubMcpProvider[] = [];
let mcpApi = true;
let mcpThrows: string | undefined;

/** Makes registration REFUSE, which is what a missing contribution point does in a real host. */
export function __setMcpThrows(message: string | undefined): void {
  mcpThrows = message;
}

export function __setMcpApi(supported: boolean): void {
  mcpApi = supported;
  mcpThrows = undefined;
  __mcpProviders.length = 0;
  (lm as { registerMcpServerDefinitionProvider?: unknown }).registerMcpServerDefinitionProvider =
    supported
      ? ((id: string, provider: StubMcpProvider['provider']) => {
          if (mcpThrows !== undefined) throw new Error(mcpThrows);
          __mcpProviders.push({ id, provider });
          return { dispose: () => {} };
        })
      : undefined;
}

let lmThrows: string | undefined;
/** Makes `registerTool` REFUSE, which is what a missing contribution point does in a real host. */
export function __setLmThrows(message: string | undefined): void {
  lmThrows = message;
}

export function __setLm(supported: boolean): void {
  lmSupported = supported;
  lmThrows = undefined;
  __lmRegistered.length = 0;
  (lm as { registerTool?: unknown }).registerTool = supported
    ? ((name: string, impl: LmToolImpl) => {
        if (lmThrows !== undefined) throw new Error(lmThrows);
        __lmRegistered.push({ name, impl });
        return { dispose: () => {} };
      })
    : undefined;
}

export const commands = {
  // Throws on a duplicate id, as the real API does. Silently overwriting meant a
  // double-registration regression — the exact AD-12 risk — would pass tests and
  // fail on activation. Disposal is by identity, not by id, so disposing the
  // first registration cannot kill a later one's handler.
  registerCommand: (id: string, handler: (...args: unknown[]) => unknown) => {
    if (state.handlers.has(id))
      throw new Error(`command '${id}' already exists`);
    state.handlers.set(id, handler);
    return {
      dispose: () => {
        if (state.handlers.get(id) === handler) state.handlers.delete(id);
      },
    };
  },
  executeCommand: async (command: string, ...args: unknown[]) => {
    state.executed.push({ command, args });
    // Actually INVOKE a command this extension registered. Recording only was enough while
    // every test called its handler directly, but it silently no-ops a command that delegates
    // to another of ours — which is exactly what the no-project guidance does when it hands off
    // to Initialize Project. Built-in workbench commands are still recorded and not run.
    const handler = state.handlers.get(command);
    return handler ? await handler(...args) : undefined;
  },
};

/**
 * `vscode.extensions`, modelled because the MCP work made it LOAD-BEARING.
 *
 * ⛔ It returned `undefined` for every id, which was harmless while nothing called it — and stopped being harmless
 * the moment `installIntellisense.ts` started deriving the external-client launch from
 * `getExtension(EXTENSION_ID).extensionUri`. An `undefined` there means "this host cannot run a local server", so
 * every client-config assertion in `test/installIntellisense.spec.ts` began passing vacuously against a path that
 * writes nothing. `__setExtension(undefined)` puts the old answer back, so the declining branch is exercised on
 * purpose rather than by default.
 */
let installedExtension: { extensionUri: Uri; packageJSON: Record<string, unknown> } | undefined = {
  extensionUri: Uri.file('/ext'),
  packageJSON: { version: '0.0.0-test' },
};

export function __setExtension(
  extension: { extensionUri: Uri; packageJSON: Record<string, unknown> } | undefined,
): void {
  installedExtension = extension;
}

export const extensions = {
  getExtension: (_id: string) => installedExtension,
};

const state = {
  dirs: new Map<string, Entry[]>(),
  files: new Map<string, string>(),
  written: new Map<string, string>(),
  writeError: undefined as string | undefined,
  writeFailAfter: 0,
  writeCount: 0,
  folderPick: undefined as
    { uri: Uri; name: string; index: number } | undefined,
  /** Every file dialog the extension opened, with the options it opened it with, in order. */
  fileDialogs: [] as { kind: 'open' | 'save'; options: Record<string, unknown> }[],
  /** What each successive file dialog answers, consumed in call order; `undefined` is a dismissal. */
  fileDialogAnswers: [] as (string | string[] | undefined)[],
  pickerError: undefined as string | undefined,
  handlers: new Map<string, (...args: unknown[]) => unknown>(),
  log: [] as string[],
  info: [] as string[],
  /** Transient status-bar notes — recorded, because "it said so" is a claim a test should be able to check. */
  statusMessages: [] as string[],
  warnings: [] as string[],
  errors: [] as string[],
  progressShown: 0,
  progressReports: [] as { message?: string; increment?: number }[],
  createdDirs: [] as string[],
  removed: [] as string[],
  removeError: undefined as string | undefined,
  writableSchemes: new Map<string, boolean>(),
  synthesizedDirs: new Set<string>(),
  uiError: undefined as string | undefined,
  clickAction: undefined as string | undefined,
  executed: [] as { command: string; args: unknown[] }[],
  /**
   * What the extension put on the clipboard, in order.
   *
   * Recorded rather than dropped: `Copy request email` (FR-10) has NO other observable effect, so a stub
   * that accepted the write silently would let the command pass its test while copying nothing.
   */
  clipboard: [] as string[],
  /** External URIs handed to the host — the `mailto:` the request-email command offers. */
  opened: [] as string[],
  externalised: [] as string[],
  applyEditFails: false,
  getTextCalls: 0,
  quickPicks: [] as {
    items: { label: string; description?: string; detail?: string }[];
    options?: {
      matchOnDescription?: boolean;
      matchOnDetail?: boolean;
      title?: string;
      placeHolder?: string;
      canPickMany?: boolean;
    };
  }[],
  /** Per-call selections, consumed in order: an index, several indexes for `canPickMany`, or a dismissal. */
  quickPickChoices: [] as (number | number[] | undefined)[],
  /** Options each `showInputBox` was shown with, in order. */
  inputBoxes: [] as { title?: string; prompt?: string; value?: string }[],
  /** Answers `showInputBox` returns, consumed in order. `undefined` is a dismissal. */
  inputAnswers: [] as (string | undefined)[],
  workspaceFiles: [] as string[],
  config: new Map<string, unknown>(),
  configUser: new Map<string, unknown>(),
  configWrites: [] as { key: string; value: unknown; target?: number }[],
  configError: undefined as string | undefined,
  quickPickIndex: undefined as number | undefined,
  findFilesError: undefined as string | undefined,
  openedDocuments: [] as string[],
  /** Every `exclude` argument findFiles was given, so a test can assert one was passed. */
  findFileExcludes: [] as (string | undefined)[],
  /** Artificial latency on fs reads, so a test can hold a build in flight. */
  fsDelayMs: 0,
  /** Editors `showTextDocument` handed back, so a test can read the caret a command placed. */
  shownEditors: [] as {
    document: unknown;
    selection?: unknown;
    revealed?: { range: unknown; type?: number }[];
  }[],
};

export function __setFs(
  dirs: Record<string, Entry[]>,
  files: Record<string, string>,
): void {
  state.dirs = new Map(Object.entries(dirs));
  state.files = new Map(Object.entries(files));
  state.synthesizedDirs = new Set();
  state.written = new Map();
  state.writeError = undefined;
  state.writeFailAfter = 0;
  state.writeCount = 0;
}

/**
 * Makes writes fail, to exercise the failure path without touching a disk.
 *
 * `failAfter` lets a test fail PART WAY through, which is the only way to see
 * whether a partial tree is left behind — failing every write cannot distinguish
 * "nothing was written" from "nothing could be written".
 */
export function __failWrites(message: string | undefined, failAfter = 0): void {
  state.writeError = message;
  state.writeFailAfter = failAfter;
  state.writeCount = 0;
}

/**
 * @param folders  a name (path defaults to `/ws/<name>`) or an explicit
 *   `{name, path}` / `{name, uri}` pair — needed because a multi-root workspace
 *   may legitimately hold two folders with the same name at different paths, and
 *   because non-`file` schemes have to be expressible.
 */
export function __setWorkspaceFolders(
  folders:
    (string | { name: string; path?: string; uri?: string })[] | undefined,
): void {
  workspace.workspaceFolders =
    folders === undefined
      ? undefined
      : folders.map((f, index) => {
          const spec = typeof f === 'string' ? { name: f } : f;
          const uri =
            spec.uri !== undefined
              ? Uri.parse(spec.uri)
              : Uri.file(spec.path ?? `/ws/${spec.name}`);
          return { uri, name: spec.name, index };
        });
}

export function __setFolderPick(
  folder: string | { name: string; path?: string; uri?: string } | undefined,
): void {
  if (folder === undefined) {
    state.folderPick = undefined;
    return;
  }
  const spec = typeof folder === 'string' ? { name: folder } : folder;
  const uri =
    spec.uri !== undefined
      ? Uri.parse(spec.uri)
      : Uri.file(spec.path ?? `/ws/${spec.name}`);
  state.folderPick = { uri, name: spec.name, index: 0 };
}

/**
 * A dialog answer, read the way `__setFolderPick` reads a folder: a full URI keeps its scheme, a
 * bare path becomes a `file:` one.
 *
 * ⛔ NEVER `Uri.file` unconditionally — a browser host answers `vscode-vfs://…`, and a stub that
 * forced `file:` there would let a command that only works on a local disk pass the web scenarios.
 */
function __uriOf(value: string): Uri {
  return /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(value) ? Uri.parse(value) : Uri.file(value);
}

/**
 * What each successive `showOpenDialog` / `showSaveDialog` answers, in call order.
 *
 * An array entry is a multi-select open dialog; `undefined` is a DISMISSAL, which is the default
 * when the queue runs dry — see the dialogs themselves on why that matters.
 */
export function __setFileDialogAnswers(
  answers: readonly (string | readonly string[] | undefined)[],
): void {
  state.fileDialogAnswers = answers.map((answer) =>
    Array.isArray(answer) ? [...answer] : (answer as string | undefined),
  );
}

/** The options every file dialog was shown with, so a test can assert the filters and the default. */
export function __shownFileDialogs(): readonly {
  kind: 'open' | 'save';
  options: Record<string, unknown>;
}[] {
  return [...state.fileDialogs];
}

/** Makes the picker itself reject, to prove a throwing picker is still reported. */
export function __failPicker(message: string | undefined): void {
  state.pickerError = message;
}

/** Makes notification APIs throw, to prove UI failure cannot rewrite the outcome. */
export function __failUi(message: string | undefined): void {
  state.uiError = message;
}

/**
 * Per-scheme writability, as `workspace.fs.isWritableFileSystem` reports it.
 *
 * A scheme NOT named here answers `undefined` — unknown, not refused — so a test that wants a
 * read-only host has to say so explicitly rather than getting one by omission.
 */
export function __setWritableSchemes(
  schemes: Record<string, boolean> | undefined,
): void {
  state.writableSchemes = new Map(Object.entries(schemes ?? {}));
}

/** Workspace trust, the second per-workspace fact that cannot be known at activation. */
export function __setWorkspaceTrust(trusted: boolean): void {
  workspace.isTrusted = trusted;
}

/** Makes `delete` fail, so an unwind that cannot complete is reported honestly. */
export function __failRemoves(message: string | undefined): void {
  state.removeError = message;
}

/** The action a test "clicks" in a notification. */
export function __clickAction(label: string | undefined): void {
  state.clickAction = label;
}

/** Which quick-pick entry the user picks; `undefined` means they dismissed it. */
/** Make `findFiles` reject, standing in for a folder that vanished mid-scan. */
export function __failFindFiles(message: string | undefined): void {
  state.findFilesError = message;
}

export function __setQuickPickIndex(index: number | undefined): void {
  state.quickPickIndex = index;
}

/**
 * What the user picks in each successive quick-pick, in call order.
 *
 * An array entry is a multi-select (`canPickMany`); `undefined` is a dismissal. Needed once a flow shows
 * more than one picker — Story 2.3 shows the type multi-select and then the insert picker.
 */
/**
 * What each successive `showInputBox` returns, in call order.
 *
 * `undefined` is a DISMISSAL, which is not the same as `''` — an empty value is legitimate, so a command has
 * to tell them apart and a test has to be able to drive both.
 */
export function __setInputAnswers(
  answers: readonly (string | undefined)[],
): void {
  state.inputAnswers = [...answers];
}

/** The options every `showInputBox` was shown with, so a test can assert the title and the seeded value. */
export function __shownInputBoxes(): readonly {
  title?: string;
  prompt?: string;
  value?: string;
}[] {
  return [...state.inputBoxes];
}

export function __setQuickPickChoices(
  choices: readonly (number | number[] | undefined)[],
): void {
  state.quickPickChoices = [...choices];
}

/** Documents `showTextDocument` was asked to open. */
export function __openedDocuments(): string[] {
  return [...state.openedDocuments];
}

/**
 * The active editor's file, or none.
 *
 * Carries a real DOCUMENT and a `selection`, because a real `TextEditor` has both. The previous version
 * handed back a bare `{ uri }` and a synthetic selection: consumers that only wanted the path passed,
 * and the first one to call `document.lineAt` threw — a failure that looks like a code defect and is
 * really a stub that modelled something the editor never produces.
 *
 * The text comes from whatever `__setOpenDocument` registered for this path, so a test that set up a
 * file gets that file. Use `__setActiveCursor` when the caret's POSITION matters.
 */
export function __setActiveFile(path: string | undefined): void {
  if (path === undefined) {
    window.activeTextEditor = undefined;
    return;
  }
  const uri = Uri.file(path);
  const key = uri.toString();
  const existing = workspace.textDocuments.find(
    (d) => d.uri.toString() === key,
  );
  const document = existing ?? makeDocument(uri, state.files.get(path) ?? '');
  const origin = new Position(0, 0);
  window.activeTextEditor = {
    document,
    selection: { active: origin, start: origin, end: origin },
  };
}

/**
 * Register a document as OPEN, with text and a version.
 *
 * Versions start at 1 and increment on every change, as the real host does — a consumer comparing a
 * watermark against a version needs the number to move for the comparison to mean anything.
 */
/**
 * A document with `lineAt`/`lineCount`, not only `getText`.
 *
 * A code-action provider reads the buffer line by line — that is how it finds which property a value
 * belongs to without parsing the whole file on every hover. A stub offering only `getText` would push
 * production code into re-splitting the text itself, which is a convenience the real editor does not
 * require and would hide a real API mistake.
 */
function makeDocument(uri: Uri, text: string, languageId = 'yaml') {
  let current = text;
  const doc = {
    uri,
    version: 1,
    languageId,
    /**
     * The document's line ending, DERIVED from its text.
     *
     * Added for Story 3.9's repoint edits: inserting a bare `\n` into a CRLF document leaves a mixed-ending line,
     * so the code reads `document.eol` — and a stub without it would report `undefined` and exercise only the LF
     * path, which is how an EOL defect stays invisible on Linux.
     */
    get eol() {
      return current.includes('\r\n') ? EndOfLine.CRLF : EndOfLine.LF;
    },
    /**
     * Unsaved changes, modelled as "the buffer differs from disk" (Story: build recovery, 2026-08-05).
     *
     * That is the real semantic, and it matters here rather than being cosmetic: a build reads through
     * `vscode.workspace.fs` — the disk — so the extension has to pass the host's unsaved text as an
     * overlay. Without `isDirty` a stub cannot tell that path from the saved one, and the bug it exists
     * to catch is exactly a rebuild that ignored the developer's unsaved fix.
     */
    get isDirty() {
      // Dirty means the buffer DIVERGES from a file that exists on disk. A document with no disk entry
      // is not "dirty" — it is a fixture that only ever existed in the editor, and calling it dirty put
      // its text into every build overlay and silently replaced the composed fixture. That regressed a
      // Task drill-down test to offering `id` alone, which is how the over-eager version was caught.
      const onDisk = state.files.get(uri.path);
      return onDisk !== undefined && onDisk !== current;
    },
    getText: () => {
      // COUNTED, because it is the one call every cursor resolve has to make. The epic-close review
      // needed to know how many times a provider resolves the cursor for one answer, and counting the
      // read is a truthful oracle where a spy on the resolver would not be — production calls the real
      // one.
      state.getTextCalls += 1;
      return current;
    },
    get lineCount() {
      return current.split('\n').length;
    },
    lineAt: (line: number) => ({
      text: current.split('\n')[line] ?? '',
      lineNumber: line,
    }),
    /**
     * Character offset of a position — what a language provider passes to a resolver.
     *
     * Absent before, so `offsetAt` returned undefined and every provider resolved the cursor at the
     * START of the file. A completion test then asserted an empty list and looked like a code defect.
     */
    offsetAt: (position: { line: number; character: number }): number => {
      const lines = current.split('\n');
      let offset = 0;
      for (let i = 0; i < position.line && i < lines.length; i += 1) {
        offset += (lines[i]?.length ?? 0) + 1;
      }
      return offset + position.character;
    },
    positionAt: (offset: number): { line: number; character: number } => {
      const before = current.slice(0, offset).split('\n');
      return {
        line: before.length - 1,
        character: (before[before.length - 1] ?? '').length,
      };
    },
    __setText: (next: string) => {
      current = next;
    },
  };
  return doc;
}

export function __setOpenDocumentAs(
  path: string,
  text: string,
  languageId: string,
): void {
  const uri = Uri.file(path);
  const key = uri.toString();
  const at = workspace.textDocuments.findIndex((d) => d.uri.toString() === key);
  if (at !== -1) workspace.textDocuments.splice(at, 1);
  workspace.textDocuments.push(makeDocument(uri, text, languageId));
}

/**
 * Put the caret somewhere, in a document the host has open (Phase 3 Story 1.2).
 *
 * `__setActiveFile` sets only the file, which is all the status bar needs. Anything reading the CARET
 * needs a real document as well — the action surfaces call `document.offsetAt(position)` and
 * `getText()`, and a bare `{ uri }` would fail on both.
 */
export function __setActiveCursor(
  path: string,
  text: string,
  offset: number,
  /** End of the selection, when the test is modelling one. Defaults to a bare caret. */
  endOffset = offset,
): void {
  __setOpenDocumentAs(path, text, 'yaml');
  const uri = Uri.file(path);
  const key = uri.toString();
  const document = workspace.textDocuments.find(
    (d) => d.uri.toString() === key,
  )! as ReturnType<typeof makeDocument>;
  const active = document.positionAt(offset);
  const end = document.positionAt(endOffset);
  // `start`/`end` as well as `active`, because that is the `Selection` shape production reads — a stub
  // offering only `active` would push the insertion code into re-deriving a selection it was given.
  window.activeTextEditor = {
    document,
    selection: { active, start: active, end },
  };
  /**
   * The ACTIVE editor is also a VISIBLE one — added 2026-08-06.
   *
   * In VS Code `activeTextEditor` is always among `visibleTextEditors`, and this stub left the list empty. A
   * caller that moves the caret in an already-visible editor therefore found none and opened the file
   * instead, which is precisely the defect that lost the preview panel — and it passed, because the stub
   * modelled a state the editor cannot be in.
   *
   * `visibleRanges` stays EMPTY, which keeps `codeLens`'s documented fallback ("no ranges means scan the whole
   * file") behaving exactly as before.
   */
  const visibleEntry = {
    document,
    visibleRanges: [] as Range[],
    selection: { active, start: active, end } as unknown as Selection,
    viewColumn: 1,
    revealed: [] as { range: Range; type?: number }[],
    revealRange(range: Range, type?: number) {
      visibleEntry.revealed.push({ range, type });
    },
  };
  const at = window.visibleTextEditors.findIndex(
    (e) => e.document.uri.toString() === key,
  );
  if (at >= 0) window.visibleTextEditors[at] = visibleEntry;
  else window.visibleTextEditors.push(visibleEntry);
}

/** Make `applyEdit` refuse, standing in for a read-only file. */
export function __failApplyEdit(fail: boolean): void {
  state.applyEditFails = fail;
}

export function __setOpenDocument(path: string, text: string): void {
  const uri = Uri.file(path);
  const key = uri.toString();
  const existing = workspace.textDocuments.find(
    (d) => d.uri.toString() === key,
  );
  if (existing) {
    existing.version += 1;
    (existing as unknown as { __setText(t: string): void }).__setText?.(text);
    (existing as { getText(): string }).getText = () => text;
    return;
  }
  workspace.textDocuments.push(makeDocument(uri, text));
}

/** Fire an editor/watcher event the way the real host would. */
export async function __fire(
  which: keyof typeof __emitters,
  value?: unknown,
): Promise<void> {
  // A text-document event is given as `{uri, text}` for brevity and expanded into the shape the real
  // host sends, so production code is not written against a convenience the editor does not offer.
  if (
    (which === 'changeTextDocument' ||
      which === 'openTextDocument' ||
      which === 'saveTextDocument') &&
    value !== undefined &&
    typeof value === 'object' &&
    'uri' in (value as Record<string, unknown>)
  ) {
    const { uri, text } = value as { uri: string; text: string };
    __setOpenDocument(uri, text);
    const document = workspace.textDocuments.find(
      (d) => d.uri.toString() === Uri.file(uri).toString(),
    )!;
    const event = which === 'changeTextDocument' ? { document } : document;
    for (const handler of [...__emitters[which]]) await handler(event as never);
    return;
  }
  for (const handler of [...__emitters[which]]) await handler(value as never);
}

export function __setUiKind(kind: (typeof UIKind)[keyof typeof UIKind]): void {
  env.uiKind = kind;
}

export function __reset(): void {
  __setFs({}, {});
  env.uiKind = UIKind.Desktop;
  state.quickPickIndex = undefined;
  state.quickPickChoices = [];
  state.inputBoxes = [];
  state.inputAnswers = [];
  state.findFilesError = undefined;
  state.openedDocuments = [];
  state.findFileExcludes = [];
  state.fsDelayMs = 0;
  state.shownEditors = [];
  workspace.textDocuments.length = 0;
  window.activeTextEditor = undefined;
  statusBarItem.text = '';
  statusBarItem.visible = false;
  for (const key of Object.keys(__emitters) as (keyof typeof __emitters)[]) {
    __emitters[key].length = 0;
  }
  __setWorkspaceFolders(undefined);
  __setFolderPick(undefined);
  state.fileDialogs = [];
  state.fileDialogAnswers = [];
  // Writable and trusted by default: the ordinary local workspace, so a test only declares the
  // degraded host it is actually about.
  __setWritableSchemes({ file: true, 'vscode-remote': true, 'vscode-vfs': true });
  __setWorkspaceTrust(true);
  state.handlers.clear();
  __resetCodeActions();
  __resetTreeViews();
  __resetCompletion();
  __resetNavigation();
  __resetSymbols();
  __resetWebviews();
  __resetCodeLens();
  window.visibleTextEditors = [];
  __resetQuickPicks();
  __resetInputBoxes();
  state.log = [];
  state.info = [];
  state.statusMessages = [];
  state.warnings = [];
  state.errors = [];
  state.progressShown = 0;
  state.progressReports = [];
  state.createdDirs = [];
  state.removed = [];
  state.removeError = undefined;
  state.uiError = undefined;
  state.pickerError = undefined;
  state.clickAction = undefined;
  state.executed = [];
  state.clipboard = [];
  state.opened = [];
  state.externalised = [];
  state.applyEditFails = false;
  state.getTextCalls = 0;
  state.quickPicks = [];
  state.workspaceFiles = [];
  state.config = new Map();
  state.configUser = new Map();
  state.configWrites = [];
  state.configError = undefined;
}

/** Files `findFiles` should report — used to place marker files in a fake workspace. */
export function __setWorkspaceFiles(paths: string[]): void {
  state.workspaceFiles = paths;
}

/** Pre-populates WORKSPACE-scope config, to prove foreign entries survive. */
export function __setConfig(
  section: string,
  key: string,
  value: unknown,
): void {
  state.config.set(`${section}.${key}`, value);
}

/** Pre-populates USER-scope config — must never be copied into workspace settings. */
export function __setUserConfig(
  section: string,
  key: string,
  value: unknown,
): void {
  state.configUser.set(`${section}.${key}`, value);
}

/** Makes a configuration write fail. */
export function __failConfig(message: string | undefined): void {
  state.configError = message;
}

export function __ui(): {
  log: string[];
  info: string[];
  statusMessages: string[];
  warnings: string[];
  errors: string[];
  progressShown: number;
  progressReports: { message?: string; increment?: number }[];
  createdDirs: string[];
  removed: string[];
  executed: { command: string; args: unknown[] }[];
  configWrites: { key: string; value: unknown; target?: number }[];
  clipboard: string[];
  opened: string[];
  externalised: string[];
} {
  return {
    log: state.log,
    info: state.info,
    statusMessages: state.statusMessages,
    warnings: state.warnings,
    errors: state.errors,
    progressShown: state.progressShown,
    progressReports: state.progressReports,
    createdDirs: state.createdDirs,
    removed: state.removed,
    executed: state.executed,
    configWrites: state.configWrites,
    clipboard: state.clipboard,
    opened: state.opened,
    externalised: state.externalised,
  };
}

export function __written(): Map<string, string> {
  return state.written;
}

export function __outputChannel(): typeof outputChannel {
  return outputChannel;
}

/** How many times a document's text has been read — one per cursor resolve. */
export function __getTextCalls(): number {
  return state.getTextCalls;
}

export function __resetGetTextCalls(): void {
  state.getTextCalls = 0;
}

/** The most recent Quick Pick's items and options, or none if one was never shown. */
export function __lastQuickPick():
  | {
      items: { label: string; description?: string; detail?: string }[];
      options?: {
        matchOnDescription?: boolean;
        matchOnDetail?: boolean;
        title?: string;
        placeHolder?: string;
      };
    }
  | undefined {
  return state.quickPicks[state.quickPicks.length - 1];
}

/**
 * EVERY Quick Pick shown, in order.
 *
 * A flow that shows several — Story 2.3 shows the type multi-select and then the insert picker — cannot be
 * asserted through `__lastQuickPick` alone.
 */
export function __quickPickCalls(): readonly {
  items: { label: string; description?: string; detail?: string }[];
  options?: {
    matchOnDescription?: boolean;
    matchOnDetail?: boolean;
    title?: string;
    placeHolder?: string;
    canPickMany?: boolean;
  };
}[] {
  return [...state.quickPicks];
}

/** Which command ids are currently registered. */
export function __registeredCommands(): string[] {
  return [...state.handlers.keys()];
}

export async function __invoke(id: string, ...args: unknown[]): Promise<unknown> {
  const handler = state.handlers.get(id);
  if (handler === undefined) throw new Error(`No command registered: ${id}`);
  // Arguments FORWARDED. They were dropped, which made every argument-driven command — the Quick Fix
  // applier, `Copy request email` — testable only through its no-argument branch.
  return handler(...args);
}

/**
 * Diagnostics (Phase 2 Story 1.1).
 *
 * Modelled closely enough to catch the mistakes that matter, and the important one is REPLACEMENT
 * semantics: `set` replaces a URI's entries rather than adding to them, and a URI that is never
 * `set` again keeps its old entries forever. Both are why AD-8a insists on a single publisher, and a
 * stub that merely accumulated calls would let either bug pass.
 */
export enum DiagnosticSeverity {
  Error = 0,
  Warning = 1,
  Information = 2,
  Hint = 3,
}

export class Position {
  constructor(
    readonly line: number,
    readonly character: number,
  ) {}
}

export class Range {
  readonly start: Position;
  readonly end: Position;

  /**
   * Both overloads the real API has: `(Position, Position)` and `(line, char, line, char)`.
   *
   * The four-number form was the only one modelled, and `new Range(pos, pos)` therefore produced
   * `start = new Position(positionObject, positionObject)` — `start.line` was an object, `document.lineAt`
   * got handed it, and the resulting line text was silently the wrong one. That made a correct provider
   * look broken in two tests and would have made an incorrect one look fine. Exactly the class of stub
   * infidelity the code review flagged.
   */
  constructor(
    startLineOrStart: number | Position,
    startCharacterOrEnd: number | Position,
    endLine?: number,
    endCharacter?: number,
  ) {
    if (typeof startLineOrStart === 'number') {
      this.start = new Position(
        startLineOrStart,
        startCharacterOrEnd as number,
      );
      this.end = new Position(endLine ?? startLineOrStart, endCharacter ?? 0);
      return;
    }
    this.start = startLineOrStart;
    this.end = startCharacterOrEnd as Position;
  }

  /** Real vscode returns the overlap, or undefined. The provider uses it to scope to the cursor. */
  intersection(other: Range): Range | undefined {
    const startLine = Math.max(this.start.line, other.start.line);
    const endLine = Math.min(this.end.line, other.end.line);
    if (startLine > endLine) return undefined;
    return new Range(startLine, 0, endLine, 0);
  }
}

/**
 * A place in a file (Phase 3 Story 3.1).
 *
 * Models both real constructor forms. `new Location(uri, position)` collapses to an empty range at
 * that position, which is how the real API behaves and how a provider says "the top of this file"
 * when a component's range is unknown — so a stub that only accepted a Range would make the
 * range-less path untestable, and that path is the one a file mid-keystroke takes.
 */
export class Location {
  readonly range: Range;

  constructor(
    readonly uri: Uri,
    rangeOrPosition: Range | Position,
  ) {
    this.range =
      rangeOrPosition instanceof Range
        ? rangeOrPosition
        : new Range(rangeOrPosition, rangeOrPosition);
  }
}

/**
 * Symbol kinds, values matching the real API (Phase 3 Story 3.2).
 *
 * Only the members this extension uses. The VALUES matter, not just the names: a test asserting
 * `SymbolKind.Class` against a stub that numbered its members differently would pass while the editor
 * rendered the wrong icon — the same class of stub infidelity the `Range` overload bug was.
 */
export const SymbolKind = {
  Class: 4,
  Method: 5,
  Property: 6,
  Field: 7,
  Interface: 10,
  Function: 11,
  Variable: 12,
  Constant: 13,
  Struct: 22,
  Event: 23,
} as const;

export class DocumentSymbol {
  children: DocumentSymbol[] = [];
  constructor(
    readonly name: string,
    readonly detail: string,
    readonly kind: number,
    readonly range: Range,
    readonly selectionRange: Range,
  ) {}
}

export class SymbolInformation {
  constructor(
    readonly name: string,
    readonly kind: number,
    readonly containerName: string,
    readonly location: Location,
  ) {}
}

/**
 * One inline lens (Phase 3 Story 3.3).
 *
 * The real class takes an optional command and exposes `isResolved`; this extension always supplies the
 * command, so the resolve path is not modelled rather than modelled wrongly.
 */
export class CodeLens {
  constructor(
    readonly range: Range,
    readonly command: {
      title: string;
      command: string;
      arguments?: unknown[];
    },
  ) {}
}

/**
 * A selection (Phase 3 Story 3.3's Find References command).
 *
 * Extends `Range` as the real class does, so code that assigns a Selection where a Range is expected
 * behaves the same in tests as in the editor.
 */
export class Selection extends Range {
  constructor(
    readonly anchor: Position,
    readonly active: Position,
  ) {
    super(anchor, active);
  }
}

/**
 * Reveal strategies (Phase 3 Story 3.4), values matching the real API.
 *
 * Only the members used. A restored caret below the fold is not "back where I was thinking", so the
 * reveal is part of the behaviour rather than decoration — which is why the editor stub records it.
 */
export const TextEditorRevealType = {
  Default: 0,
  InCenter: 1,
  InCenterIfOutsideViewport: 2,
  AtTop: 3,
} as const;

/** Where a panel opens. Values match the real API. */
export const ViewColumn = { Active: -1, Beside: -2, One: 1, Two: 2 } as const;

/**
 * A Webview panel (Phase 4 Story 1.1).
 *
 * Models the surface the preview actually uses, and records what was set on it. `html` in particular is
 * recorded rather than merely accepted: every security requirement in that story is a property of the
 * emitted string, so a stub that swallowed it would make the one thing worth asserting unobservable.
 *
 * `localResourceRoots` and `enableScripts` are kept for the same reason — NFR-10 is about which origins the
 * panel may load from, and that is a property of the OPTIONS, not of the HTML.
 */
export interface StubWebviewPanel {
  readonly viewType: string;
  title: string;
  /** Whether the panel was created without taking focus — Story 3.7 AC-2's observable. */
  readonly preserveFocus: boolean;
  readonly webview: {
    html: string;
    readonly cspSource: string;
    readonly options: Record<string, unknown>;
    onDidReceiveMessage: (
      listener: (message: unknown) => unknown,
    ) => Disposable;
    postMessage: (message: unknown) => Promise<boolean>;
    asWebviewUri: (uri: Uri) => Uri;
  };
  readonly options: Record<string, unknown>;
  reveal: (column?: number, preserveFocus?: boolean) => void;
  /** One entry per `reveal`: whether the caller asked to KEEP the editor's focus. */
  readonly revealPreserveFocus: boolean[];
  onDidDispose: (listener: () => void) => Disposable;
  onDidChangeViewState: (listener: () => void) => Disposable;
  /** Whether this is the panel on screen. Exactly one open panel has it. */
  active: boolean;
  /** Whether the panel is rendered at all — a background tab is not. */
  visible: boolean;
  dispose: () => void;
  /** Test-only: deliver a message as the Webview would. */
  __send: (message: unknown) => Promise<void>;
  /** Test-only: bring this panel to the front, deactivating the others. */
  __activate: () => void;
  __fireViewState: () => void;
  readonly revealed: number[];
  disposed: boolean;
}

const webviewPanels: StubWebviewPanel[] = [];

export function __webviewPanels(): readonly StubWebviewPanel[] {
  return webviewPanels;
}

export function __resetWebviews(): void {
  webviewPanels.length = 0;
}

export class Diagnostic {
  source?: string;
  code?: string | number;
  relatedInformation?: unknown[];
  tags?: unknown[];
  constructor(
    readonly range: Range,
    readonly message: string,
    readonly severity: DiagnosticSeverity = DiagnosticSeverity.Error,
  ) {}
}

export interface StubDiagnosticCollection {
  readonly name: string;
  set(uri: Uri, diagnostics: readonly Diagnostic[]): void;
  delete(uri: Uri): void;
  clear(): void;
  dispose(): void;
  /** Current entries, keyed by URI string — the state a developer would see in the panel. */
  readonly entries: Map<string, readonly Diagnostic[]>;
  readonly disposed: boolean;
}

const diagnosticCollections: StubDiagnosticCollection[] = [];

const publishedDiagnostics: [Uri, Diagnostic[]][] = [];
/** Seeds `languages.getDiagnostics()`, so the agent tool that reads the Problems panel can be driven. */
export function __setDiagnostics(entries: [Uri, Diagnostic[]][]): void {
  publishedDiagnostics.length = 0;
  publishedDiagnostics.push(...entries);
}

export const languages = {
  getDiagnostics(): [Uri, Diagnostic[]][] {
    return publishedDiagnostics;
  },
  registerCompletionItemProvider(
    selector: unknown,
    provider: {
      provideCompletionItems(
        document: unknown,
        position: unknown,
        token: { isCancellationRequested: boolean },
      ): CompletionItem[] | undefined;
    },
  ): Disposable {
    completionProviders.push({ selector, provider });
    return new Disposable(() => {
      const at = completionProviders.findIndex((p) => p.provider === provider);
      if (at !== -1) completionProviders.splice(at, 1);
    });
  },
  registerCodeActionsProvider(
    selector: unknown,
    provider: { provideCodeActions(document: unknown, range: Range): unknown },
  ): Disposable {
    return __registerCodeActionsProviderInto(selector, provider);
  },
  registerHoverProvider(
    selector: unknown,
    provider: (typeof hoverProviders)[number]['provider'],
  ): Disposable {
    hoverProviders.push({ selector, provider });
    return new Disposable(() => {
      const at = hoverProviders.findIndex((p) => p.provider === provider);
      if (at !== -1) hoverProviders.splice(at, 1);
    });
  },
  registerDefinitionProvider(
    selector: unknown,
    provider: NavigationProvider,
  ): Disposable {
    definitionProviders.push({ selector, provider });
    return new Disposable(() => {
      const at = definitionProviders.findIndex((p) => p.provider === provider);
      if (at !== -1) definitionProviders.splice(at, 1);
    });
  },
  registerReferenceProvider(
    selector: unknown,
    provider: NavigationProvider,
  ): Disposable {
    referenceProviders.push({ selector, provider });
    return new Disposable(() => {
      const at = referenceProviders.findIndex((p) => p.provider === provider);
      if (at !== -1) referenceProviders.splice(at, 1);
    });
  },
  registerRenameProvider(
    selector: unknown,
    provider: RenameProviderLike,
  ): Disposable {
    renameProviders.push({ selector, provider });
    return new Disposable(() => {
      const at = renameProviders.findIndex((p) => p.provider === provider);
      if (at !== -1) renameProviders.splice(at, 1);
    });
  },
  registerDocumentSymbolProvider(
    selector: unknown,
    provider: SymbolProvider,
  ): Disposable {
    documentSymbolProviders.push({ selector, provider });
    return new Disposable(() => {
      const at = documentSymbolProviders.findIndex(
        (p) => p.provider === provider,
      );
      if (at !== -1) documentSymbolProviders.splice(at, 1);
    });
  },
  registerCodeLensProvider(
    selector: unknown,
    provider: LensProvider,
  ): Disposable {
    codeLensProviders.push({ selector, provider });
    return new Disposable(() => {
      const at = codeLensProviders.findIndex((p) => p.provider === provider);
      if (at !== -1) codeLensProviders.splice(at, 1);
    });
  },
  registerWorkspaceSymbolProvider(provider: SymbolProvider): Disposable {
    workspaceSymbolProviders.push({ provider });
    return new Disposable(() => {
      const at = workspaceSymbolProviders.findIndex(
        (p) => p.provider === provider,
      );
      if (at !== -1) workspaceSymbolProviders.splice(at, 1);
    });
  },
  createDiagnosticCollection(name: string): StubDiagnosticCollection {
    const entries = new Map<string, readonly Diagnostic[]>();
    const collection: StubDiagnosticCollection = {
      name,
      entries,
      disposed: false,
      set(uri, diagnostics) {
        // REPLACES. Appending here would hide the very failure AD-8a exists to prevent.
        entries.set(uri.toString(), [...diagnostics]);
      },
      delete(uri) {
        entries.delete(uri.toString());
      },
      clear() {
        entries.clear();
      },
      dispose() {
        entries.clear();
        (collection as { disposed: boolean }).disposed = true;
      },
    };
    diagnosticCollections.push(collection);
    return collection;
  },
};

/** Every collection created since the last reset — so a test can assert how MANY exist. */
export function __diagnosticCollections(): readonly StubDiagnosticCollection[] {
  return diagnosticCollections;
}

export function __resetDiagnostics(): void {
  diagnosticCollections.length = 0;
}

/* ── Code actions (Phase 2 Story 1.7) ────────────────────────────────────── */

export const CodeActionKind = {
  QuickFix: { value: 'quickfix' },
} as const;

export class CodeAction {
  diagnostics?: unknown[];
  command?: { command: string; title: string; arguments?: unknown[] };
  disabled?: { reason: string };
  edit?: WorkspaceEdit;
  isPreferred?: boolean;
  constructor(
    readonly title: string,
    readonly kind?: unknown,
  ) {}
}

/** One recorded edit, so a test can assert the RANGE rather than a rewritten document. */
export interface StubEdit {
  readonly uri: string;
  readonly kind: 'replace' | 'delete' | 'insert';
  readonly range: Range;
  readonly text?: string;
}

/**
 * One edit to one range, with the static factories the real API exposes.
 *
 * Added for Story 3.9's repoint completion, which returns `additionalTextEdits` — a completion that moves several
 * identity fields at once cannot be expressed any other way. `WorkspaceEdit` below models the multi-file case; this
 * is the single-document one.
 */
/** Line-ending kinds, as the real API enumerates them. */
export enum EndOfLine {
  LF = 1,
  CRLF = 2,
}

export class TextEdit {
  constructor(
    readonly range: Range,
    readonly newText: string,
  ) {}

  static replace(range: Range, newText: string): TextEdit {
    return new TextEdit(range, newText);
  }

  static insert(position: Position, newText: string): TextEdit {
    return new TextEdit(new Range(position, position), newText);
  }

  static delete(range: Range): TextEdit {
    return new TextEdit(range, '');
  }
}

export class WorkspaceEdit {
  readonly edits: StubEdit[] = [];
  replace(uri: Uri, range: Range, text: string): void {
    this.edits.push({ uri: uri.toString(), kind: 'replace', range, text });
  }
  delete(uri: Uri, range: Range): void {
    this.edits.push({ uri: uri.toString(), kind: 'delete', range });
  }
  insert(uri: Uri, position: Position, text: string): void {
    this.edits.push({
      uri: uri.toString(),
      kind: 'insert',
      range: new Range(
        position.line,
        position.character,
        position.line,
        position.character,
      ),
      text,
    });
  }
  /** Real vscode returns `[uri, TextEdit[]][]`; only the uri is read. */
  entries(): [Uri, unknown[]][] {
    const byUri = new Map<string, StubEdit[]>();
    for (const edit of this.edits) {
      const bucket = byUri.get(edit.uri);
      if (bucket) bucket.push(edit);
      else byUri.set(edit.uri, [edit]);
    }
    return [...byUri].map(([uri, list]) => [Uri.parse(uri), list]);
  }
}

interface AppliedEdit {
  readonly edit: WorkspaceEdit;
  readonly isRefactoring: boolean;
}
const appliedEdits: AppliedEdit[] = [];
const codeActionProviders: {
  selector: unknown;
  provider: { provideCodeActions(document: unknown, range: Range): unknown };
}[] = [];

/** Registered so a test can invoke the provider directly, as the editor would on a lightbulb. */
/**
 * Does a `DocumentSelector` match this document?
 *
 * Implemented because NOT implementing it hid a real defect: the provider was registered with
 * `{ language: 'yaml' }`, and in a workspace where another extension claims `.yaml` for its own
 * language the provider was never asked for actions at all. A stub that ignores the selector cannot
 * tell "offered nothing" from "never consulted".
 */
export function __selectorMatches(
  selector: unknown,
  document: { languageId?: string; uri: Uri },
): boolean {
  const filters = Array.isArray(selector) ? selector : [selector];
  return filters.some((f) => {
    if (typeof f === 'string') return f === document.languageId;
    const filter = f as { language?: string; pattern?: string };
    if (filter.language !== undefined)
      return filter.language === document.languageId;
    if (filter.pattern !== undefined) {
      // Enough of a glob for `**/*.yaml`: compare the extension the pattern ends with.
      const ext = filter.pattern.slice(filter.pattern.lastIndexOf('.'));
      return document.uri.path.endsWith(ext);
    }
    return false;
  });
}

export function __registerCodeActionsProviderInto(
  selector: unknown,
  provider: { provideCodeActions(document: unknown, range: Range): unknown },
): Disposable {
  codeActionProviders.push({ selector, provider });
  return new Disposable(() => {
    const at = codeActionProviders.findIndex((p) => p.provider === provider);
    if (at !== -1) codeActionProviders.splice(at, 1);
  });
}

export function __codeActionProviders(): readonly {
  selector: unknown;
  provider: { provideCodeActions(document: unknown, range: Range): unknown };
}[] {
  return codeActionProviders;
}

/** Only the providers the editor would actually CONSULT for this document. */
export function __codeActionProvidersFor(document: {
  languageId?: string;
  uri: Uri;
}): readonly {
  provider: { provideCodeActions(document: unknown, range: Range): unknown };
}[] {
  return codeActionProviders.filter((p) =>
    __selectorMatches(p.selector, document),
  );
}

export function __appliedEdits(): readonly AppliedEdit[] {
  return appliedEdits;
}

export function __resetCodeActions(): void {
  codeActionProviders.length = 0;
  appliedEdits.length = 0;
}

export function __recordApplyEdit(
  edit: WorkspaceEdit,
  isRefactoring: boolean,
): void {
  appliedEdits.push({ edit, isRefactoring });
}

/** A `line`/`character` position back to an offset in `text`, for applying a ranged edit. */
function offsetOfPosition(
  text: string,
  position: { line: number; character: number },
): number {
  let offset = 0;
  for (let line = 0; line < position.line; line += 1) {
    const next = text.indexOf('\n', offset);
    // A range past the end of the document clamps, as the real editor does.
    if (next === -1) return text.length;
    offset = next + 1;
  }
  return Math.min(offset + position.character, text.length);
}

/**
 * Apply a `WorkspaceEdit` to the in-memory documents AND the backing file.
 *
 * Both, because production reads through both: `workspace.fs.readFile` for the file that is not open, and
 * `openTextDocument().getText()` for the buffer. A stub that updated only one would make a re-plan against
 * the document look like a re-plan against stale text.
 *
 * Edits are applied back-to-front so earlier offsets stay valid, which is what the real editor does for the
 * edits within a single `WorkspaceEdit`.
 */
function __applyEditToDocuments(edit: WorkspaceEdit): void {
  const byUri = new Map<string, typeof edit.edits>();
  for (const one of edit.edits) {
    const bucket = byUri.get(one.uri);
    if (bucket) bucket.push(one);
    else byUri.set(one.uri, [one]);
  }

  for (const [uriString, edits] of byUri) {
    const uri = Uri.parse(uriString);
    const document = workspace.textDocuments.find(
      (d) => d.uri.toString() === uriString,
    );
    const current =
      document?.getText() ??
      state.written.get(uri.path) ??
      state.files.get(uri.path);
    if (current === undefined) continue;

    const ordered = [...edits].sort(
      (a, b) =>
        offsetOfPosition(current, b.range.start) -
        offsetOfPosition(current, a.range.start),
    );
    let text = current;
    for (const one of ordered) {
      const start = offsetOfPosition(text, one.range.start);
      const end = offsetOfPosition(text, one.range.end);
      text =
        text.slice(0, start) +
        (one.kind === 'delete' ? '' : (one.text ?? '')) +
        text.slice(end);
    }

    if (document) __setOpenDocument(uri.path, text);
    // The disk copy too: an edit to a file that is not open is written through by the real editor, and the
    // writer re-reads through `fs` on its next call.
    state.written.set(uri.path, text);
    state.files.set(uri.path, text);
  }
}

/* ── InputBox, the imperative API (Phase 3 Story 2.1) ─────────────────────── */

/**
 * `createInputBox`, modelled because `showInputBox` cannot express AC 4.
 *
 * The AC wants the normalized key "shown live" AND checked in real time. `validateInput` returns only a
 * message; it cannot render the forming key beside the field. So the prompt uses the imperative API, and
 * this stub exists to let a test drive keystrokes and read back BOTH the `prompt` (the forming key) and
 * the `validationMessage` (the collision or the rejection).
 *
 * `__type` fires the change handler exactly as typing does, so a test asserts the feedback a developer
 * would actually see rather than the result of a single final call.
 */
export const InputBoxValidationSeverity = {
  Info: 1,
  Warning: 2,
  Error: 3,
} as const;

export interface StubInputBox {
  title?: string;
  value: string;
  placeholder?: string;
  prompt?: string;
  validationMessage?: string | { message: string; severity: number };
  ignoreFocusOut?: boolean;
  readonly shown: boolean;
  onDidChangeValue(handler: (value: string) => void): { dispose(): void };
  onDidAccept(handler: () => void): { dispose(): void };
  onDidHide(handler: () => void): { dispose(): void };
  show(): void;
  hide(): void;
  dispose(): void;
  /** Test driver: type a value, firing the change handler as the editor would. */
  __type(value: string): void;
  /** Test driver: press Enter. */
  __accept(): void;
  /** Test driver: set the value without a change event, then press Enter. */
  __acceptWithoutChangeEvent(value: string): void;
  /** Test driver: dismiss with Escape. */
  __dismiss(): void;
}

const inputBoxes: StubInputBox[] = [];

function makeInputBox(): StubInputBox {
  const changes: ((value: string) => void)[] = [];
  const accepts: (() => void)[] = [];
  const hides: (() => void)[] = [];
  let shown = false;
  let disposed = false;

  const box: StubInputBox = {
    value: '',
    get shown() {
      return shown;
    },
    onDidChangeValue: (handler) => {
      changes.push(handler);
      return { dispose: () => {} };
    },
    onDidAccept: (handler) => {
      accepts.push(handler);
      return { dispose: () => {} };
    },
    onDidHide: (handler) => {
      hides.push(handler);
      return { dispose: () => {} };
    },
    show: () => {
      shown = true;
    },
    hide: () => {
      if (!shown) return;
      shown = false;
      for (const handler of [...hides]) handler();
    },
    dispose: () => {
      // Disposing a VISIBLE box hides it, so `onDidHide` fires — faithful to the real API, and the reason
      // a `finish` helper needs its once-only guard.
      const wasShown = shown;
      disposed = true;
      shown = false;
      if (wasShown) for (const handler of [...hides]) handler();
    },
    __type: (value: string) => {
      if (!shown || disposed) return;
      box.value = value;
      for (const handler of [...changes]) handler(value);
    },
    __accept: () => {
      if (!shown || disposed) return;
      for (const handler of [...accepts]) handler();
    },
    /**
     * Test driver: set the value WITHOUT firing the change handler, then accept.
     *
     * Models paste-then-Enter delivered as one input event, an IME candidate committed with Enter, and a
     * host that coalesces change events. A consumer that resolved a cached render instead of re-reading
     * `value` would create a variable under a name the developer never saw — and no test could see that
     * until this driver existed.
     */
    __acceptWithoutChangeEvent: (value: string) => {
      if (!shown || disposed) return;
      box.value = value;
      for (const handler of [...accepts]) handler();
    },
    __dismiss: () => box.hide(),
  };
  return box;
}

/** The most recently created input box. */
export function __lastInputBox(): StubInputBox | undefined {
  return inputBoxes[inputBoxes.length - 1];
}

/** Every input box created, in order — so "it never prompted at all" is assertable. */
export function __inputBoxes(): readonly StubInputBox[] {
  return [...inputBoxes];
}

export function __resetInputBoxes(): void {
  inputBoxes.length = 0;
}

/* ── QuickPick, the imperative API (Phase 3 Story 1.4) ────────────────────── */

/**
 * `createQuickPick`, modelled properly rather than approximated.
 *
 * `showQuickPick` cannot do what Story 1.4 needs: it has no Back button and no step counter, so a
 * "multi-step Quick Pick" built on it is a sequence of unrelated dialogs. The imperative API is the
 * native multi-step idiom, and stubbing it is what lets AC 3's "stepped back through without restarting"
 * be a test rather than a claim.
 *
 * The important behaviours modelled: `onDidAccept` fires with whatever `activeItems` holds,
 * `onDidTriggerButton` fires with the button, `onDidHide` fires on dismissal, and a HIDDEN picker is
 * inert — a flow that kept reading a hidden picker would leak a step.
 */
export const QuickInputButtons = { Back: { id: 'back', tooltip: 'Back' } };

export interface StubQuickPick<T> {
  title?: string;
  step?: number;
  totalSteps?: number;
  placeholder?: string;
  matchOnDescription?: boolean;
  matchOnDetail?: boolean;
  buttons: readonly unknown[];
  items: readonly T[];
  activeItems: readonly T[];
  selectedItems: readonly T[];
  busy?: boolean;
  ignoreFocusOut?: boolean;
  readonly shown: boolean;
  onDidAccept(handler: () => void): { dispose(): void };
  onDidTriggerButton(handler: (button: unknown) => void): { dispose(): void };
  onDidHide(handler: () => void): { dispose(): void };
  onDidChangeValue(handler: (value: string) => void): { dispose(): void };
  /** What the developer has typed. Real API surface, and the finders re-rank from it. */
  value: string;
  show(): void;
  hide(): void;
  dispose(): void;
  /**
   * Test driver: TYPE, firing the change handlers exactly as the editor does per keystroke.
   *
   * Added 2026-08-06 with the typo-tolerant finders. Without it a test could open a picker and read the list
   * it opened with, but never the list a developer would actually see after typing — which is the entire
   * behaviour those finders exist for. The InputBox stub has had the same driver all along.
   */
  __type(value: string): void;
  /** Test driver: pick the item at `index`, as a developer pressing Enter on it would. */
  __accept(index: number): void;
  /** Test driver: press the Back button. */
  __back(): void;
  /** Test driver: dismiss with Escape. */
  __dismiss(): void;
}

const quickPicks: StubQuickPick<never>[] = [];

function makeQuickPick<T>(): StubQuickPick<T> {
  const accepts: (() => void)[] = [];
  const buttonHandlers: ((button: unknown) => void)[] = [];
  const hides: (() => void)[] = [];
  const values: ((value: string) => void)[] = [];
  let shown = false;
  let disposed = false;

  const pick: StubQuickPick<T> = {
    buttons: [],
    items: [],
    activeItems: [],
    selectedItems: [],
    value: '',
    get shown() {
      return shown;
    },
    onDidAccept: (handler) => {
      accepts.push(handler);
      return { dispose: () => {} };
    },
    onDidTriggerButton: (handler) => {
      buttonHandlers.push(handler);
      return { dispose: () => {} };
    },
    onDidHide: (handler) => {
      hides.push(handler);
      return { dispose: () => {} };
    },
    onDidChangeValue: (handler) => {
      values.push(handler);
      return { dispose: () => {} };
    },
    /**
     * Shown — and, when a test has set `__setQuickPickIndex`, ANSWERED on the next tick.
     *
     * The driver `showQuickPick` already honours, applied here too (2026-08-06). A command that switched from
     * `showQuickPick` to `createQuickPick` — which the finders had to, because only the latter can bypass the
     * built-in filter for a typo match — otherwise hung forever in every test that had been driving it the
     * simple way, and the failure looked like a deadlock rather than like a missing stub feature.
     *
     * A test that wants to drive the interaction itself sets no index and calls `__accept`, exactly as before:
     * `undefined` means "the developer is still looking".
     */
    show: () => {
      shown = true;
      if (state.quickPickIndex !== undefined) {
        const at = state.quickPickIndex;
        setTimeout(() => pick.__accept(at), 0);
      }
    },
    hide: () => {
      if (!shown) return;
      shown = false;
      for (const handler of [...hides]) handler();
    },
    /**
     * Disposing a VISIBLE quick pick hides it, so `onDidHide` fires.
     *
     * Faithful to the real API, and the reason it matters: a `finish` helper that disposes the picker
     * re-enters itself through this path. Without a once-only guard that is unbounded recursion, and a
     * stub whose `dispose` was silent would have called the guard dead code.
     */
    dispose: () => {
      const wasShown = shown;
      disposed = true;
      shown = false;
      if (wasShown) for (const handler of [...hides]) handler();
    },
    __type: (value: string) => {
      if (!shown || disposed) return;
      pick.value = value;
      for (const handler of [...values]) handler(value);
    },
    __accept: (index: number) => {
      // A hidden or disposed picker is inert. Modelled because a flow that kept reading one would leak a
      // step, and the leak would be invisible in a stub that always responded.
      if (!shown || disposed) return;
      const chosen = pick.items[index];
      pick.activeItems = chosen === undefined ? [] : [chosen];
      pick.selectedItems = pick.activeItems;
      for (const handler of [...accepts]) handler();
    },
    __back: () => {
      if (!shown || disposed) return;
      for (const handler of [...buttonHandlers])
        handler(QuickInputButtons.Back);
    },
    __dismiss: () => pick.hide(),
  };
  return pick;
}

/** Every Quick Pick created, in order. */
export function __quickPicks(): readonly StubQuickPick<never>[] {
  return quickPicks;
}

/** The most recently created one. */
export function __lastCreatedQuickPick<T>(): StubQuickPick<T> | undefined {
  return quickPicks[quickPicks.length - 1] as StubQuickPick<T> | undefined;
}

export function __resetQuickPicks(): void {
  quickPicks.length = 0;
}

/* ── TreeView (Phase 2 Story 2.1) ─────────────────────────────────────────── */

export class ThemeIcon {
  /**
   * The real one takes a COLOR as its second argument, and a stub that dropped it threw
   * `ThemeColor is not a constructor` the first time the tree coloured a warning icon — a
   * missing-stub failure that looked like a bug in the tree.
   */
  constructor(
    readonly id: string,
    readonly color?: ThemeColor,
  ) {}
}

/** A colour by theme KEY, resolved by the editor. Held so a test can assert which key was asked for. */
export class ThemeColor {
  constructor(readonly id: string) {}
}

export enum TreeItemCollapsibleState {
  None = 0,
  Collapsed = 1,
  Expanded = 2,
}

export class TreeItem {
  /**
   * The row's identity, which is how `reveal` matches a freshly-built node to the row on screen.
   *
   * Absent from this stub until the tree needed to reveal anything: the provider rebuilds its nodes on every
   * `getChildren`, so without an explicit id the editor's derived handle differs between the node handed to
   * `reveal` and the one it drew, and the branch expands onto no selection.
   */
  id?: string;
  description?: string;
  tooltip?: string;
  contextValue?: string;
  command?: unknown;
  iconPath?: unknown;
  resourceUri?: Uri;
  constructor(
    readonly label: string,
    readonly collapsibleState: TreeItemCollapsibleState = TreeItemCollapsibleState.None,
  ) {}
}

export class EventEmitter<T> {
  readonly #listeners: ((value: T) => void)[] = [];
  /** The real API exposes `event` as a function that registers a listener. */
  readonly event = (listener: (value: T) => void): Disposable => {
    this.#listeners.push(listener);
    return new Disposable(() => {
      const at = this.#listeners.indexOf(listener);
      if (at !== -1) this.#listeners.splice(at, 1);
    });
  };
  fire(value: T): void {
    for (const listener of [...this.#listeners]) listener(value);
  }
  dispose(): void {
    this.#listeners.length = 0;
  }
}

/** A created tree view, recorded so a test can drive it as the editor would. */
export interface StubTreeView<T> {
  readonly id: string;
  readonly provider: {
    getTreeItem(node: T): TreeItem | Thenable<TreeItem>;
    getChildren(node?: T): T[] | Thenable<T[] | undefined> | undefined;
    /** Optional in the real API, and the reason `reveal` can work at all — see the stub's `reveal`. */
    getParent?(node: T): T | undefined | null | Thenable<T | undefined | null>;
    onDidChangeTreeData?: (listener: (value: unknown) => void) => Disposable;
  };
  message?: string;
  title?: string;
  visible: boolean;
  disposed: boolean;
  /** How many times the provider announced a change — refresh behaviour is assertable. */
  refreshes: number;
  /**
   * What the view has selected, as the editor holds it.
   *
   * WRITTEN by `reveal({ select: true })` and read by the provider, because the real view's selection is the
   * thing a second reveal must not fight with — a tree row opens its file, and the file becoming active is
   * what asks for the reveal in the first place.
   */
  selection: T[];
  /** Every `reveal` the extension asked for, in order, with the options it passed. */
  readonly revealed: {
    node: T;
    options?: { select?: boolean; focus?: boolean; expand?: boolean | number };
  }[];
  reveal(
    node: T,
    options?: { select?: boolean; focus?: boolean; expand?: boolean | number },
  ): Promise<void>;
  dispose(): void;
}

const treeViews: StubTreeView<never>[] = [];

export function __treeViews(): readonly StubTreeView<never>[] {
  return treeViews;
}

export function __resetTreeViews(): void {
  treeViews.length = 0;
}

/* ── Completion (Phase 3 Story 1.1) ───────────────────────────────────────── */

export enum CompletionItemKind {
  Value = 11,
  Reference = 17,
}

/**
 * `vscode.Hover` (Phase 4 Story 1.6).
 *
 * `contents` is an ARRAY in the real API even for one entry, and that is not incidental here: it is the
 * shape that lets several providers' contributions stack in one popup, which is the mechanism AC 1's
 * "wraps rather than replaces" relies on.
 */
export class Hover {
  readonly contents: MarkdownString[];
  constructor(contents: MarkdownString | MarkdownString[]) {
    this.contents = Array.isArray(contents) ? contents : [contents];
  }
}

export class MarkdownString {
  constructor(public value = '') {}
}

export class CompletionItem {
  detail?: string;
  documentation?: MarkdownString | string;
  insertText?: string;
  sortText?: string;
  /**
   * The span the accept REPLACES.
   *
   * Modelled because omitting it hid a real defect: without a range VS Code falls back to the word at the
   * caret, and `*` is not a word character — so a typed `**` prefix survived the accept and produced
   * unparseable YAML. A stub with no `range` field could not tell a provider that sets one from a provider
   * that does not.
   */
  range?: Range;
  /** What the native filter matches against, when it is not the label. */
  filterText?: string;
  command?: { command: string; title: string; arguments?: unknown[] };
  constructor(
    readonly label: string,
    readonly kind?: CompletionItemKind,
  ) {}
}

/** A cancellation token a test can flip, so AD-14 is assertable rather than assumed. */
export class CancellationTokenSource {
  #cancelled = false;
  readonly token: { readonly isCancellationRequested: boolean };
  constructor() {
    const owner = this;
    this.token = {
      get isCancellationRequested(): boolean {
        return owner.#isCancelled;
      },
    };
  }
  get #isCancelled(): boolean {
    return this.#cancelled;
  }
  cancel(): void {
    this.#cancelled = true;
  }
}

const completionProviders: {
  selector: unknown;
  provider: {
    provideCompletionItems(
      document: unknown,
      position: unknown,
      token: { isCancellationRequested: boolean },
    ): CompletionItem[] | undefined;
  };
}[] = [];

export function __completionProviders(): readonly {
  selector: unknown;
  provider: {
    provideCompletionItems(
      document: unknown,
      position: unknown,
      token: { isCancellationRequested: boolean },
    ): CompletionItem[] | undefined;
  };
}[] {
  return completionProviders;
}

export function __resetCompletion(): void {
  completionProviders.length = 0;
}

/**
 * Definition and reference providers (Phase 3 Story 3.1).
 *
 * Modelled the same way as the completion registry above, and for the same reason: a test has to be
 * able to invoke the registered provider rather than assert that registration merely happened. The
 * code-action stub was once registration-only, and a provider whose selector never matched looked
 * correctly wired for two stories.
 *
 * `selector` is kept so a test can check WHAT the provider was registered for. The Kubernetes
 * extension claiming `.yaml` as `helm` already broke a language-only selector once, so this is not a
 * hypothetical detail.
 */
type NavigationProvider = {
  provideDefinition?(
    document: unknown,
    position: unknown,
    token: { isCancellationRequested: boolean },
  ): unknown;
  provideReferences?(
    document: unknown,
    position: unknown,
    context: unknown,
    token: { isCancellationRequested: boolean },
  ): unknown;
};

const definitionProviders: {
  selector: unknown;
  provider: NavigationProvider;
}[] = [];
const referenceProviders: {
  selector: unknown;
  provider: NavigationProvider;
}[] = [];

/**
 * Hover providers (Phase 4 Story 1.6).
 *
 * Recorded rather than invoked for the caller, because the STORY's claim is that this extension contributes
 * ALONGSIDE the YAML extension's schema hover rather than replacing it — so a test needs to see that exactly
 * one provider was registered and what it returns, not a merged popup the real editor would assemble.
 */
const hoverProviders: {
  selector: unknown;
  provider: {
    provideHover(
      document: unknown,
      position: unknown,
    ): Promise<{ contents: { value: string }[] } | undefined> | undefined;
  };
}[] = [];

export function __hoverProviders(): readonly {
  selector: unknown;
  provider: {
    provideHover(
      document: unknown,
      position: unknown,
    ): Promise<{ contents: { value: string }[] } | undefined> | undefined;
  };
}[] {
  return hoverProviders;
}

export function __definitionProviders(): readonly {
  selector: unknown;
  provider: NavigationProvider;
}[] {
  return definitionProviders;
}

export function __referenceProviders(): readonly {
  selector: unknown;
  provider: NavigationProvider;
}[] {
  return referenceProviders;
}

export function __resetNavigation(): void {
  definitionProviders.length = 0;
  referenceProviders.length = 0;
}

/** Document- and workspace-symbol providers (Phase 3 Story 3.2), invokable like the others. */
type SymbolProvider = {
  provideDocumentSymbols?(
    document: unknown,
    token: { isCancellationRequested: boolean },
  ): unknown;
  provideWorkspaceSymbols?(
    query: string,
    token: { isCancellationRequested: boolean },
  ): unknown;
};

const documentSymbolProviders: {
  selector: unknown;
  provider: SymbolProvider;
}[] = [];

/** A `RenameProvider`, for Story 2.1. Both halves are optional in the real API, so both are here. */
export type RenameProviderLike = {
  prepareRename?(
    document: unknown,
    position: unknown,
    token?: unknown,
  ): unknown | Promise<unknown>;
  provideRenameEdits?(
    document: unknown,
    position: unknown,
    newName: string,
    token?: unknown,
  ): unknown | Promise<unknown>;
};

const renameProviders: { selector: unknown; provider: RenameProviderLike }[] = [];

export function __renameProviders(): readonly {
  selector: unknown;
  provider: RenameProviderLike;
}[] {
  return renameProviders;
}
const workspaceSymbolProviders: { provider: SymbolProvider }[] = [];

export function __documentSymbolProviders(): readonly {
  selector: unknown;
  provider: SymbolProvider;
}[] {
  return documentSymbolProviders;
}

export function __workspaceSymbolProviders(): readonly {
  provider: SymbolProvider;
}[] {
  return workspaceSymbolProviders;
}

export function __resetSymbols(): void {
  documentSymbolProviders.length = 0;
  renameProviders.length = 0;
  workspaceSymbolProviders.length = 0;
}

/** CodeLens providers (Phase 3 Story 3.3), invokable, with the change event kept for assertion. */
type LensProvider = {
  onDidChangeCodeLenses?: unknown;
  provideCodeLenses?(
    document: unknown,
    token: { isCancellationRequested: boolean },
  ): unknown;
};

const codeLensProviders: { selector: unknown; provider: LensProvider }[] = [];

export function __codeLensProviders(): readonly {
  selector: unknown;
  provider: LensProvider;
}[] {
  return codeLensProviders;
}

export function __resetCodeLens(): void {
  codeLensProviders.length = 0;
}

/**
 * Make filesystem reads slow, so a build can be caught mid-flight.
 *
 * Exists for one reason: the coalescing of build requests can only be tested if a second request can
 * arrive while the first build is still running, and with an instant fake filesystem every build finishes
 * between two events. A real build is 200-700 ms and keystrokes are 50 ms apart, so the window this
 * creates is the ordinary case in the editor and the impossible case in a test.
 */
export function __slowFs(ms: number): void {
  state.fsDelayMs = ms;
}

/** The `exclude` patterns findFiles was called with, newest last. */
export function __findFileExcludes(): readonly (string | undefined)[] {
  return state.findFileExcludes;
}

/** The editors shown, newest last — for asserting where a command put the caret. */
export function __shownEditors(): readonly {
  document: unknown;
  selection?: unknown;
  revealed?: { range: unknown; type?: number }[];
}[] {
  return state.shownEditors;
}

/**
 * Put a document on screen with a given visible range (Phase 3 Story 3.3).
 *
 * `ranges` is a LIST because a folded region splits the viewport into several, and a provider taking
 * only the first silently drops every lens below the first fold.
 */
export function __setVisibleRanges(
  path: string,
  ranges: [number, number][],
): void {
  window.visibleTextEditors = [
    {
      document: { uri: Uri.file(path) },
      visibleRanges: ranges.map(([from, to]) => new Range(from, 0, to, 0)),
    },
  ];
}

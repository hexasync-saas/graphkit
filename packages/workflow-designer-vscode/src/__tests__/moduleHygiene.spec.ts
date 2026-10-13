/**
 * The small, pure module-level invariants the big ATDD suites cannot reach.
 *
 * Each test below is a REGRESSION: it fails against the implementation that shipped before it.
 */
import { describe, expect, test } from 'vitest';
import { lazyModule } from '../lazyModule.js';
import { escapeHtml } from '../escapeHtml.js';
import { nextHeadingOffset } from '../guidelinesView.js';

describe('lazyModule', () => {
  test('[P0] a FAILED first import is not memoised — the next invocation retries', async () => {
    /**
     * ⛔ Memoising the rejection turned one transient import error into a command that could never
     * work again for the life of the window, with no retry path short of reloading the editor.
     */
    let attempts = 0;
    const module = lazyModule(async () => {
      attempts += 1;
      if (attempts === 1) throw new Error('chunk load failed');
      return { ready: true };
    });

    await expect(module.get()).rejects.toThrow('chunk load failed');
    expect(module.peek()).toBeUndefined();
    await expect(module.get()).resolves.toEqual({ ready: true });
    expect(attempts).toBe(2);
    expect(module.peek()).toEqual({ ready: true });
  });

  test('[P0] a SUCCESSFUL import is still loaded exactly once, including under concurrency', async () => {
    let attempts = 0;
    const module = lazyModule(async () => {
      attempts += 1;
      return { id: attempts };
    });
    const [first, second] = await Promise.all([module.get(), module.get()]);
    expect(attempts).toBe(1);
    expect(first).toBe(second);
  });

  test('[P0] two callers that race a FAILING import both see the failure, and one retry follows', async () => {
    let attempts = 0;
    const module = lazyModule(async () => {
      attempts += 1;
      throw new Error(`boom ${attempts}`);
    });
    const settled = await Promise.allSettled([module.get(), module.get()]);
    expect(settled.every(outcome => outcome.status === 'rejected')).toBe(true);
    // Both callers rode the SAME in-flight attempt; only a later invocation retries.
    expect(attempts).toBe(1);
    await expect(module.get()).rejects.toThrow('boom 2');
    expect(attempts).toBe(2);
  });
});

describe('escapeHtml', () => {
  test('[P0] all five rules, from the ONE module both webviews import', () => {
    expect(escapeHtml(`<a href="x" title='y'>&</a>`))
      .toBe('&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;&lt;/a&gt;');
    // Ampersand FIRST, or the escapes escape each other.
    expect(escapeHtml('&lt;')).toBe('&amp;lt;');
  });
});

;

describe('the guidelines topic scan', () => {
  const sliceFrom = (content: string, from: number): string => {
    const next = nextHeadingOffset(content, from);
    return next < 0 ? content.slice(from) : content.slice(from, next + 1);
  };

  test('[P0] a `## ` line INSIDE a fenced block does not end the topic', () => {
    /**
     * ⛔ REGRESSION. A bare `indexOf('\n## ')` is not a heading scan: the corpus is markdown with
     * fenced examples in it, and a fence is free to contain a line starting `## ` — a shell
     * comment, a YAML comment, a nested markdown sample. The topic was cut off mid-example and the
     * reader got the truncation under `ok: true`.
     */
    const content = [
      '## playground',
      'Open the playground like this:',
      '```bash',
      '## not a heading — a shell comment',
      'code --playground',
      '```',
      'And that is all.',
      '',
      '## mcp',
      'The next topic.',
      '',
    ].join('\n');

    const section = sliceFrom(content, 0);
    expect(section).toContain('## not a heading');
    expect(section).toContain('And that is all.');
    expect(section).not.toContain('The next topic.');
  });

  test('[P0] a fence is closed only by its OWN marker, and an unterminated one runs to the end', () => {
    const tilde = ['## a', '~~~', '```', '## still inside', '~~~', '## b', 'next'].join('\n');
    expect(sliceFrom(tilde, 0)).toContain('## still inside');
    expect(sliceFrom(tilde, 0)).not.toContain('next');

    const unterminated = ['## a', '```', '## swallowed', 'no close'].join('\n');
    expect(nextHeadingOffset(unterminated, 0)).toBe(-1);
  });

  test('[P0] an ordinary following heading still ends the topic, and the last one runs to the end', () => {
    const plain = ['## a', 'body', '## b', 'tail'].join('\n');
    expect(sliceFrom(plain, 0)).toBe('## a\nbody\n');
    expect(nextHeadingOffset(plain, plain.indexOf('## b'))).toBe(-1);
  });
});

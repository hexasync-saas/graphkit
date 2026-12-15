import { fileURLToPath } from 'node:url';

/** The repository root: the browser runners and the example builds resolve paths from it. */
export const repo = fileURLToPath(new URL('../..', import.meta.url));

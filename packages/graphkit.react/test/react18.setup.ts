// Runs before each spec of the React 18 project, in that spec's own worker process. React's CommonJS files require
// `react` and `react-dom` by name; this redirects those requests to the React 18 copies installed as `react-18` and
// `react-dom-18`, so React 18 never loads a React 19 module.
import { registerHooks } from 'node:module';

const from = new URL('../package.json', import.meta.url).href;
const REACT = /^react(-dom)?(\/.*)?$/;

registerHooks({
  resolve(specifier, context, nextResolve) {
    const match = REACT.exec(specifier);
    if (!match) return nextResolve(specifier, context);
    return nextResolve(`react${match[1] ?? ''}-18${match[2] ?? ''}`, { ...context, parentURL: from });
  },
});

import { fileURLToPath } from 'node:url';
import { checkDesignerApiStability } from './lib/designerApiStability.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
console.log(`Designer API stability: ${checkDesignerApiStability(root)} explicitly classified export entries.`);

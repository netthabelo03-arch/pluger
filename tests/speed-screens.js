// The screen table from src/app.js, read as text: app.js itself starts the app when imported.
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
const block = /export const SCREENS = \{([\s\S]*?)\n\};/.exec(app)[1];
export const SCREENS_FOR_TEST = Object.fromEntries([...block.matchAll(/^\s+'?([\w-]+)'?: \['([\w-]+)', '(\w+)'\],$/gm)].map((m) => [m[1], [m[2], m[3]]]));

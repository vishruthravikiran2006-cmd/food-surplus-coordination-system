/**
 * Runner for the integration suites.
 *
 * Usage:
 *   1. Start the API with the short lifecycle interval:
 *        LIFECYCLE_INTERVAL_MS=5000 npm run dev
 *   2. In another terminal:
 *        npm run test:integration
 *
 * Both suites talk to a live server over HTTP (API_URL, default
 * http://127.0.0.1:5000) and use the demo seed accounts.
 */
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const suites = ['api-flows.mjs', 'lifecycle.mjs'];

const results = [];

for (const suite of suites) {
  // eslint-disable-next-line no-console
  console.log(`\n──────── ${suite} ────────`);
  const code = await new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(here, suite)], { stdio: 'inherit', env: process.env });
    child.on('exit', (c) => resolve(c ?? 1));
  });
  results.push({ suite, code });
}

const failed = results.filter((r) => r.code !== 0);
// eslint-disable-next-line no-console
console.log(`\n${results.length - failed.length}/${results.length} integration suites passed`);
if (failed.length) {
  // eslint-disable-next-line no-console
  console.log('Failed:', failed.map((f) => f.suite).join(', '));
  process.exit(1);
}

/**
 * Syntax-checks every JavaScript file in server/src and server/tests.
 * Run with: npm run check   (from the server folder)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const folders = ['src', 'tests', 'scripts'];

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.isFile() && /\.(js|mjs)$/.test(entry.name)) out.push(full);
  }
  return out;
}

const files = folders.flatMap((f) => walk(path.join(root, f)));
let failed = 0;
for (const file of files) {
  try {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
  } catch (err) {
    failed += 1;
    console.error(`\n✗ ${path.relative(root, file)}`);
    console.error(String(err.stderr || err.message).trim());
  }
}

if (failed) {
  console.error(`\n${failed} file(s) have syntax errors.`);
  process.exit(1);
}
console.log(`✓ Syntax OK for ${files.length} server files`);

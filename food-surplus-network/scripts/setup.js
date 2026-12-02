/**
 * One-time setup for beginners.
 *   1. Creates server/.env from server/.env.example (with a random JWT_SECRET)
 *   2. Creates client/.env from client/.env.example
 * Safe to run again: existing files are never overwritten.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const serverDir = path.join(root, 'server');
const clientDir = path.join(root, 'client');

function ensureEnv(dir, exampleName, transform) {
  const example = path.join(dir, exampleName);
  const target = path.join(dir, '.env');
  if (fs.existsSync(target)) {
    console.log(`• ${path.relative(root, target)} already exists — left untouched`);
    return;
  }
  if (!fs.existsSync(example)) {
    console.warn(`! ${path.relative(root, example)} is missing`);
    return;
  }
  let content = fs.readFileSync(example, 'utf8');
  if (transform) content = transform(content);
  fs.writeFileSync(target, content);
  console.log(`✓ Created ${path.relative(root, target)}`);
}

ensureEnv(serverDir, '.env.example', (content) =>
  content.replace(/^JWT_SECRET=.*$/m, `JWT_SECRET=${crypto.randomBytes(32).toString('hex')}`),
);
ensureEnv(clientDir, '.env.example');

console.log('');
console.log('Next steps:');
console.log('  1. Make sure MongoDB is running (or set MONGO_URI in server/.env to an Atlas link)');
console.log('  2. npm install');
console.log('  3. npm run seed');
console.log('  4. npm run dev');

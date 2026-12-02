/**
 * Starts the API server and the React dev server together.
 * Usage: npm run dev   (from the project root)
 */
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const isWin = process.platform === 'win32';
const npm = isWin ? 'npm.cmd' : 'npm';

const colors = { server: '\x1b[36m', client: '\x1b[35m', reset: '\x1b[0m' };

function start(name, cwd, args) {
  const child = spawn(npm, ['run', ...args], {
    cwd,
    shell: isWin,
    env: { ...process.env, FORCE_COLOR: '1' },
  });
  const prefix = `${colors[name]}[${name}]${colors.reset} `;
  const pipe = (stream, out) => {
    stream.setEncoding('utf8');
    let buffer = '';
    stream.on('data', (chunk) => {
      buffer += chunk;
      const lines = buffer.split('\n');
      buffer = lines.pop();
      for (const line of lines) out.write(`${prefix}${line}\n`);
    });
  };
  pipe(child.stdout, process.stdout);
  pipe(child.stderr, process.stderr);
  child.on('exit', (code) => {
    if (code !== 0 && code !== null) {
      console.error(`${prefix}exited with code ${code}`);
    }
  });
  return child;
}

const children = [
  start('server', path.join(root, 'server'), ['dev']),
  start('client', path.join(root, 'client'), ['dev']),
];

console.log('');
console.log('  Food Surplus Network is starting...');
console.log('  ➜  API:    http://localhost:5000/api/health');
console.log('  ➜  App:    http://localhost:5173');
console.log('  Press Ctrl+C to stop both servers.');
console.log('');

function stopAll() {
  for (const child of children) {
    try {
      if (isWin && child.pid) {
        spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { shell: true, stdio: 'ignore' });
      } else {
        child.kill('SIGTERM');
      }
    } catch {
      /* already stopped */
    }
  }
}

process.on('SIGINT', () => {
  stopAll();
  process.exit(0);
});
process.on('SIGTERM', () => {
  stopAll();
  process.exit(0);
});

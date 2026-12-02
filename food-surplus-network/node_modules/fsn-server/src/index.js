import { env, assertEnv } from './config/env.js';
import { connectDb, disconnectDb } from './config/db.js';
import { createApp } from './app.js';
import { startLifecycle, stopLifecycle } from './services/lifecycle.js';
import { assistantInfo } from './services/assistant/ai.js';

let server = null;
let shuttingDown = false;

async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n[server] ${signal} received — shutting down gracefully...`);
  stopLifecycle();
  try {
    if (server) await new Promise((resolve) => server.close(resolve));
    await disconnectDb();
  } catch (err) {
    console.error('[server] Error during shutdown:', err.message);
  }
  process.exit(0);
}

async function main() {
  assertEnv();
  await connectDb();

  const app = createApp();
  server = app.listen(env.port, '0.0.0.0', () => {
    const ai = assistantInfo();
    console.log('');
    console.log('  Food Surplus Network API');
    console.log(`  ➜  http://localhost:${env.port}/api/health`);
    console.log(`  ➜  AI assistant: ${ai.offline ? 'offline rule-based (no API key)' : `${ai.label} (${ai.model})`}`);
    console.log(`  ➜  Statistics time zone: ${env.statsTz}`);
    console.log('');
  });

  startLifecycle();

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('unhandledRejection', (reason) => {
    console.error('[process] Unhandled promise rejection:', reason);
  });
  process.on('uncaughtException', (err) => {
    console.error('[process] Uncaught exception:', err);
    shutdown('uncaughtException');
  });
}

main().catch((err) => {
  if (err?.isConfigError) {
    console.error(err.message);
  } else {
    console.error('[server] Failed to start:', err);
  }
  process.exit(1);
});

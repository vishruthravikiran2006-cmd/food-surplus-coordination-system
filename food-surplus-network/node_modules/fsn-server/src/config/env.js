import dotenv from 'dotenv';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const SERVER_ROOT = path.resolve(__dirname, '../..');

dotenv.config({ path: path.join(SERVER_ROOT, '.env') });

const int = (value, fallback) => {
  const n = parseInt(value, 10);
  return Number.isFinite(n) ? n : fallback;
};

const str = (value, fallback = '') => (typeof value === 'string' && value.trim() ? value.trim() : fallback);

const bool = (value, fallback = false) => {
  const v = str(value).toLowerCase();
  if (['1', 'true', 'yes', 'on'].includes(v)) return true;
  if (['0', 'false', 'no', 'off'].includes(v)) return false;
  return fallback;
};

function safeTimeZone(tz) {
  try {
    Intl.DateTimeFormat('en', { timeZone: tz });
    return tz;
  } catch {
    return 'Asia/Kolkata';
  }
}

export const env = {
  nodeEnv: str(process.env.NODE_ENV, 'development'),
  port: int(process.env.PORT, 5000),
  mongoUri: str(process.env.MONGO_URI),
  jwtSecret: str(process.env.JWT_SECRET),
  jwtExpiresIn: str(process.env.JWT_EXPIRES_IN, '7d'),

  clientOrigins: str(process.env.CLIENT_ORIGIN, 'http://localhost:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),

  // When the app is embedded in someone else's page (Arena's live preview, a
  // classroom LMS, an intranet dashboard) helmet's CSP must name that ancestor.
  // Default "self" blocks every iframe; set FRAME_ANCESTORS to allow hosts.
  frameAncestors: str(process.env.FRAME_ANCESTORS, "'self'"),
  allowPreviewOrigins: bool(process.env.ALLOW_PREVIEW_ORIGINS, 'true'),

  geminiApiKey: str(process.env.GEMINI_API_KEY),
  groqApiKey: str(process.env.GROQ_API_KEY),
  openaiApiKey: str(process.env.OPENAI_API_KEY),
  anthropicApiKey: str(process.env.ANTHROPIC_API_KEY),
  aiProvider: str(process.env.AI_PROVIDER, 'auto').toLowerCase(),
  aiModel: str(process.env.AI_MODEL),

  lifecycleIntervalMs: Math.max(5000, int(process.env.LIFECYCLE_INTERVAL_MS, 60000)),
  claimPickupMinutes: Math.max(5, int(process.env.CLAIM_PICKUP_MINUTES, 90)),
  statsTz: safeTimeZone(str(process.env.STATS_TZ, 'Asia/Kolkata')),

  // Tunables that are intentionally not required in .env
  alertRadiusKm: Math.max(1, int(process.env.ALERT_RADIUS_KM, 5)),
  escalationRadiusKm: Math.max(1, int(process.env.ESCALATION_RADIUS_KM, 20)),
  lastCallMinutes: Math.max(5, int(process.env.LAST_CALL_MINUTES, 60)),
  reservationPickupMinutes: Math.max(15, int(process.env.RESERVATION_PICKUP_MINUTES, 120)),
  needProofRadiusMeters: Math.max(50, int(process.env.NEED_PROOF_RADIUS_METERS, 500)),
};

/**
 * Throws a friendly, beginner-readable error when the server cannot start
 * because MONGO_URI or JWT_SECRET are missing.
 */
export function assertEnv() {
  const missing = [];
  if (!env.mongoUri) missing.push('MONGO_URI');
  if (!env.jwtSecret) missing.push('JWT_SECRET');

  if (missing.length) {
    const message = [
      '',
      '  Food Surplus Network could not start.',
      `  Missing required setting(s) in server/.env: ${missing.join(', ')}`,
      '',
      '  How to fix it:',
      '    1. Copy server/.env.example to server/.env',
      '       Windows (PowerShell):  Copy-Item server\\.env.example server\\.env',
      '       Mac / Linux:          cp server/.env.example server/.env',
      '    2. Make sure MONGO_URI points to a running MongoDB database.',
      '    3. Set JWT_SECRET to any long random text, for example:',
      `       JWT_SECRET=${crypto.randomBytes(32).toString('hex')}`,
      '',
      '  Tip: "npm run setup" in the project root does steps 1-3 for you.',
      '',
    ].join('\n');
    const err = new Error(message);
    err.isConfigError = true;
    throw err;
  }

  if (env.jwtSecret.length < 16) {
    console.warn('[config] Warning: JWT_SECRET is shorter than 16 characters. Use a longer random value.');
  }
}

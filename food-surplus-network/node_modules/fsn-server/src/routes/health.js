import { Router } from 'express';
import { dbState } from '../config/db.js';
import { env } from '../config/env.js';
import { assistantInfo } from '../services/assistant/ai.js';
import { lifecycleStatus } from '../services/lifecycle.js';

const router = Router();

router.get('/', (_req, res) => {
  const db = dbState();
  res.status(db === 'connected' ? 200 : 503).json({
    status: db === 'connected' ? 'ok' : 'degraded',
    service: 'food-surplus-network-api',
    time: new Date().toISOString(),
    uptimeSeconds: Math.round(process.uptime()),
    db,
    timezone: env.statsTz,
    ai: assistantInfo(),
    lifecycle: lifecycleStatus(),
  });
});

export default router;

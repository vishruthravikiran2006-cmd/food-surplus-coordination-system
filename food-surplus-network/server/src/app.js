import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import fs from 'node:fs';
import path from 'node:path';
import { env, SERVER_ROOT } from './config/env.js';
import { notFound, errorHandler } from './middleware/error.js';
import authRoutes from './routes/auth.js';
import listingRoutes from './routes/listings.js';
import needRoutes from './routes/needs.js';
import notificationRoutes from './routes/notifications.js';
import statsRoutes from './routes/stats.js';
import disposalRoutes from './routes/disposal.js';
import assistantRoutes from './routes/assistant.js';
import communityRoutes from './routes/community.js';
import adminRoutes from './routes/admin.js';
import healthRoutes from './routes/health.js';

const rateMessage = (text) => ({ error: { message: text, code: 'RATE_LIMITED' } });

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: true,
        directives: {
          defaultSrc: ["'self'"],
          imgSrc: ["'self'", 'data:', 'blob:', 'https://*.tile.openstreetmap.org', 'https://tile.openstreetmap.org'],
          styleSrc: ["'self'", "'unsafe-inline'"],
          scriptSrc: ["'self'"],
          fontSrc: ["'self'", 'data:'],
          connectSrc: [
            "'self'",
            'https://router.project-osrm.org',
            'https://nominatim.openstreetmap.org',
            'https://*.tile.openstreetmap.org',
            'https://tile.openstreetmap.org',
          ],
          objectSrc: ["'none'"],
          frameAncestors: env.frameAncestors.split(/[\s,]+/).filter(Boolean),
          upgradeInsecureRequests: null,
        },
      },
      // X-Frame-Options cannot express a wildcard, so when CSP allows an
      // embedding host the legacy header is dropped (CSP is the real gate).
      frameguard: env.frameAncestors.includes('*') ? false : { action: 'sameorigin' },
      crossOriginEmbedderPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    }),
  );

  const allowed = new Set(env.clientOrigins);
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) return callback(null, true); // same-origin, curl, mobile apps
        if (allowed.has(origin)) return callback(null, true);
        // Local dev on any port (5173, 4173, a teammate's 3000...).
        if (
          env.nodeEnv !== 'production' &&
          /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(:\d+)?$/.test(origin)
        ) {
          return callback(null, true);
        }
        // Hosted previews/sandboxes: <port>-<id>.e2b.app and similar.
        if (env.allowPreviewOrigins && /^https:\/\/([a-z0-9-]+\.)*(e2b\.app|vercel\.app|netlify\.app)$/i.test(origin)) {
          return callback(null, true);
        }
        return callback(null, false);
      },
      credentials: true,
    }),
  );

  app.use(express.json({ limit: '6mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));

  const apiLimiter = rateLimit({
    windowMs: 5 * 60_000,
    limit: Math.max(100, parseInt(process.env.RATE_LIMIT_MAX || '1500', 10)),
    standardHeaders: true,
    legacyHeaders: false,
    message: rateMessage('Too many requests. Please slow down and try again in a few minutes.'),
  });
  // Only failed attempts count, so a classroom sharing one IP can log in freely.
  const authLimiter = rateLimit({
    windowMs: 15 * 60_000,
    limit: 30,
    skipSuccessfulRequests: true,
    // Behind the dev proxy every request may look like it comes from the same
    // IP; this app is not deployed behind an untrusted proxy, so keep it simple.
    validate: { trustProxy: false },
    standardHeaders: true,
    legacyHeaders: false,
    message: rateMessage('Too many failed login attempts. Please wait 15 minutes and try again.'),
  });

  if (env.nodeEnv !== 'test') {
    app.use((req, res, next) => {
      const start = process.hrtime.bigint();
      res.on('finish', () => {
        const noisy =
          req.path.startsWith('/api/notifications') || req.path.startsWith('/api/health') || req.path.endsWith('/track');
        if (noisy && res.statusCode < 400) return;
        const ms = Number(process.hrtime.bigint() - start) / 1e6;
        console.log(`[http] ${req.method} ${req.originalUrl} ${res.statusCode} ${ms.toFixed(0)} ms`);
      });
      next();
    });
  }

  app.use('/api', apiLimiter);
  app.use('/api/health', healthRoutes);
  app.use('/api/auth', authLimiter, authRoutes);
  app.use('/api/listings', listingRoutes);
  app.use('/api/needs', needRoutes);
  app.use('/api/notifications', notificationRoutes);
  app.use('/api/stats', statsRoutes);
  app.use('/api/disposal', disposalRoutes);
  app.use('/api/assistant', assistantRoutes);
  app.use('/api/community', communityRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api', notFound);

  // Production: serve the built client (client/dist) from the same server.
  const dist = path.resolve(SERVER_ROOT, '../client/dist');
  const indexHtml = path.join(dist, 'index.html');
  if (fs.existsSync(indexHtml)) {
    app.use(express.static(dist, { maxAge: '1h', index: false }));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) return next();
      res.sendFile(indexHtml);
    });
  }

  app.use(notFound);
  app.use(errorHandler);
  return app;
}

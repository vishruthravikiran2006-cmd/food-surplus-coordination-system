import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { asyncHandler } from '../utils/errors.js';
import { activeProvider, assistantInfo, generateReply } from '../services/assistant/ai.js';
import { buildAssistantContext } from '../services/assistant/context.js';
import { buildSystemPrompt } from '../services/assistant/prompts.js';
import { offlineReply } from '../services/assistant/offline.js';
import { suggestionsFor } from '../services/assistant/suggestions.js';

const router = Router();
const HISTORY_LIMIT = 8;

// 30 requests per minute per logged-in user (not per IP).
const chatLimiter = rateLimit({
  windowMs: 60_000,
  limit: 30,
  keyGenerator: (req) => String(req.user._id),
  standardHeaders: true,
  legacyHeaders: false,
  // The key is a user id, not an IP, so the IP fallback warning is irrelevant.
  validate: { ip: false, trustProxy: false },
  message: {
    error: {
      message: 'You are sending messages too quickly. Please wait a minute and try again.',
      code: 'RATE_LIMITED',
    },
  },
});

router.get(
  '/info',
  requireAuth,
  asyncHandler(async (req, res) => {
    const language = ['en', 'hi', 'kn'].includes(req.query.language) ? req.query.language : req.user.language || 'en';
    res.json({
      ...assistantInfo(),
      name: 'Annapurna',
      historyLimit: HISTORY_LIMIT,
      suggestions: suggestionsFor(req.user.role, language),
    });
  }),
);

router.post(
  '/chat',
  requireAuth,
  chatLimiter,
  validateBody({
    message: { type: 'string', required: true, minLength: 1, maxLength: 1000, label: 'Message' },
    language: { type: 'string', enum: ['en', 'hi', 'kn'], default: 'en' },
    history: { type: 'array', maxItems: 20, default: [] },
  }),
  asyncHandler(async (req, res) => {
    const { message, language } = req.body;

    // Only the last 8 turns are kept, and every turn is re-validated.
    const history = (Array.isArray(req.body.history) ? req.body.history : [])
      .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
      .map((m) => ({ role: m.role, content: m.content.slice(0, 2000).trim() }))
      .filter((m) => m.content)
      .slice(-HISTORY_LIMIT);

    const context = await buildAssistantContext(req.user);
    const provider = activeProvider();
    let reply;
    let mode = 'offline';
    let usedProvider = null;
    let usedModel = null;
    let fallbackReason = null;

    if (provider) {
      try {
        const result = await generateReply({
          system: buildSystemPrompt(context, language),
          messages: [...history, { role: 'user', content: message }],
          temperature: 0.3,
          maxTokens: 800,
        });
        reply = result.text;
        mode = 'ai';
        usedProvider = result.provider;
        usedModel = result.model;
      } catch (err) {
        console.warn(`[assistant] AI provider failed, using offline fallback: ${err.message}`);
        fallbackReason = err.message;
      }
    }

    if (!reply) {
      reply = offlineReply({ message, language, context });
    }

    res.json({
      reply,
      mode,
      provider: usedProvider,
      model: usedModel,
      fallbackReason,
      language,
      suggestions: suggestionsFor(req.user.role, language),
      context: {
        nearbyCount: context.nearbyFood.length,
        availableNow: context.counts.availableNow,
        month: context.month,
      },
    });
  }),
);

export default router;

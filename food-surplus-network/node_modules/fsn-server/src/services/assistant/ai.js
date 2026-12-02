/**
 * Provider-neutral AI layer.
 *
 * Whichever API key is present in server/.env is used:
 *   GEMINI_API_KEY (free) -> GROQ_API_KEY (free) -> OPENAI_API_KEY -> ANTHROPIC_API_KEY
 * Set AI_PROVIDER to force one. With no key at all, callers fall back to the
 * offline rule-based assistant.
 */
import { env } from '../../config/env.js';

export const AI_PROVIDERS = {
  gemini: {
    id: 'gemini',
    label: 'Google Gemini',
    keyField: 'geminiApiKey',
    models: ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-1.5-flash'],
  },
  groq: {
    id: 'groq',
    label: 'Groq (Llama)',
    keyField: 'groqApiKey',
    models: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant'],
  },
  openai: {
    id: 'openai',
    label: 'OpenAI',
    keyField: 'openaiApiKey',
    models: ['gpt-4o-mini', 'gpt-4.1-mini'],
  },
  anthropic: {
    id: 'anthropic',
    label: 'Anthropic Claude',
    keyField: 'anthropicApiKey',
    models: ['claude-3-5-haiku-latest', 'claude-3-5-sonnet-latest'],
  },
};

export const AI_ORDER = ['gemini', 'groq', 'openai', 'anthropic'];

export function activeProvider() {
  const explicit = env.aiProvider !== 'auto' ? env.aiProvider : '';
  const candidates = explicit ? [explicit] : AI_ORDER;
  for (const id of candidates) {
    const meta = AI_PROVIDERS[id];
    if (!meta) continue;
    const key = env[meta.keyField];
    if (!key) continue;
    const models = explicit && env.aiModel ? [env.aiModel, ...meta.models] : meta.models;
    return { ...meta, key, model: models[0], models };
  }
  return null;
}

export function assistantInfo() {
  const p = activeProvider();
  return {
    provider: p ? p.id : null,
    label: p ? p.label : 'Offline assistant',
    model: p ? p.model : null,
    offline: !p,
    rateLimitPerMinute: 30,
    languages: ['en', 'hi', 'kn'],
  };
}

/** Ensures a valid alternating user/assistant transcript that starts with a user message. */
export function normalizeMessages(messages) {
  const out = [];
  for (const m of messages) {
    if (!m || typeof m.content !== 'string' || !m.content.trim()) continue;
    const role = m.role === 'assistant' ? 'assistant' : 'user';
    const content = m.content.trim();
    if (out.length && out[out.length - 1].role === role) {
      out[out.length - 1].content += `\n\n${content}`;
    } else {
      out.push({ role, content });
    }
  }
  while (out.length && out[0].role === 'assistant') out.shift();
  return out;
}

async function requestJson(url, { headers, body, signal }) {
  let response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal,
    });
  } catch (err) {
    if (err.name === 'AbortError') {
      const timeout = new Error('The AI provider took too long to respond.');
      timeout.status = 408;
      throw timeout;
    }
    const net = new Error(`Could not reach the AI provider (${err.message}).`);
    net.status = 503;
    throw net;
  }

  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }

  if (!response.ok) {
    const apiMessage = data?.error?.message || data?.message || text.slice(0, 200) || response.statusText;
    const err = new Error(apiMessage);
    err.status = response.status;
    throw err;
  }
  return data;
}

async function callProvider(provider, model, { system, messages, temperature, maxTokens, signal }) {
  switch (provider.id) {
    case 'gemini': {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(provider.key)}`;
      const data = await requestJson(url, {
        signal,
        body: {
          systemInstruction: { parts: [{ text: system }] },
          contents: messages.map((m) => ({
            role: m.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: m.content }],
          })),
          generationConfig: { temperature, maxOutputTokens: maxTokens },
        },
      });
      const blocked = data?.promptFeedback?.blockReason;
      if (blocked) throw new Error(`The AI provider blocked this request (${blocked}).`);
      return (data?.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');
    }
    case 'groq':
    case 'openai': {
      const url =
        provider.id === 'groq'
          ? 'https://api.groq.com/openai/v1/chat/completions'
          : 'https://api.openai.com/v1/chat/completions';
      const data = await requestJson(url, {
        signal,
        headers: { Authorization: `Bearer ${provider.key}` },
        body: {
          model,
          messages: [{ role: 'system', content: system }, ...messages],
          temperature,
          max_tokens: maxTokens,
        },
      });
      return data?.choices?.[0]?.message?.content || '';
    }
    case 'anthropic': {
      const data = await requestJson('https://api.anthropic.com/v1/messages', {
        signal,
        headers: { 'x-api-key': provider.key, 'anthropic-version': '2023-06-01' },
        body: { model, max_tokens: maxTokens, system, messages, temperature },
      });
      return (data?.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
    }
    default:
      throw new Error(`Unsupported AI provider: ${provider.id}`);
  }
}

/**
 * Generates a reply with whichever provider is configured.
 * Throws when no key exists (err.code === 'NO_KEY') or the provider fails.
 */
export async function generateReply({ system, messages, temperature = 0.3, maxTokens = 800, timeoutMs = 25000 }) {
  const provider = activeProvider();
  if (!provider) {
    const err = new Error('No AI API key is configured.');
    err.code = 'NO_KEY';
    throw err;
  }

  const normalized = normalizeMessages(messages);
  if (!normalized.length) throw new Error('A user message is required.');

  let lastError;
  for (const model of provider.models) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const text = (await callProvider(provider, model, {
        system,
        messages: normalized,
        temperature,
        maxTokens,
        signal: controller.signal,
      })).trim();
      if (!text) throw new Error('The AI model returned an empty reply.');
      return { text, provider: provider.id, label: provider.label, model };
    } catch (err) {
      lastError = err;
      // Only try another model when this model name was rejected.
      if (err.status === 404 || err.status === 400) continue;
      break;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError;
}

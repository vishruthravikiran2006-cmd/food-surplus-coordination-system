import { AppError } from '../utils/errors.js';

const IMAGE_DATA_URL = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * Tiny declarative validator. Every route declares the fields it accepts, so
 * unknown fields are dropped (whitelisting) and every value is type-checked.
 *
 * Rule shape:
 *   { type, required, default, label, min, max, minLength, maxLength,
 *     enum, pattern, message, maxItems, lowercase, of }
 */
export function runValidation(source, schema, { partial = false } = {}) {
  const errors = [];
  const value = {};

  for (const [field, rule] of Object.entries(schema)) {
    const label = rule.label || field;
    const raw = source?.[field];
    const missing = raw === undefined || raw === null || raw === '';

    if (partial && raw === undefined) continue;

    if (missing) {
      if (partial) {
        if (rule.minLength) errors.push({ field, message: `${label} must be at least ${rule.minLength} characters` });
        continue;
      }
      if (rule.required) errors.push({ field, message: `${label} is required` });
      else if ('default' in rule) value[field] = typeof rule.default === 'function' ? rule.default() : rule.default;
      continue;
    }

    let parsed;
    switch (rule.type) {
      case 'string': {
        if (typeof raw !== 'string') {
          errors.push({ field, message: `${label} must be text` });
          continue;
        }
        parsed = rule.trim === false ? raw : raw.trim();
        if (rule.minLength && parsed.length < rule.minLength) {
          errors.push({ field, message: `${label} must be at least ${rule.minLength} characters` });
          continue;
        }
        if (rule.maxLength && parsed.length > rule.maxLength) {
          errors.push({ field, message: `${label} must be at most ${rule.maxLength} characters` });
          continue;
        }
        if (rule.enum && !rule.enum.includes(parsed)) {
          errors.push({ field, message: `${label} must be one of: ${rule.enum.join(', ')}` });
          continue;
        }
        if (rule.pattern && !rule.pattern.test(parsed)) {
          errors.push({ field, message: rule.message || `${label} has an invalid format` });
          continue;
        }
        if (rule.lowercase) parsed = parsed.toLowerCase();
        break;
      }
      case 'email': {
        if (typeof raw !== 'string' || !EMAIL_RE.test(raw.trim().toLowerCase())) {
          errors.push({ field, message: 'Please enter a valid email address' });
          continue;
        }
        parsed = raw.trim().toLowerCase();
        break;
      }
      case 'number':
      case 'integer': {
        const n = typeof raw === 'number' ? raw : Number(String(raw).trim());
        if (!Number.isFinite(n)) {
          errors.push({ field, message: `${label} must be a number` });
          continue;
        }
        if (rule.type === 'integer' && !Number.isInteger(n)) {
          errors.push({ field, message: `${label} must be a whole number` });
          continue;
        }
        if (rule.min !== undefined && n < rule.min) {
          errors.push({ field, message: `${label} must be at least ${rule.min}` });
          continue;
        }
        if (rule.max !== undefined && n > rule.max) {
          errors.push({ field, message: `${label} must be at most ${rule.max}` });
          continue;
        }
        parsed = n;
        break;
      }
      case 'boolean': {
        parsed = raw === true || raw === 'true' || raw === 1 || raw === '1';
        break;
      }
      case 'date': {
        const d = raw instanceof Date ? raw : new Date(raw);
        if (Number.isNaN(d.getTime())) {
          errors.push({ field, message: `${label} must be a valid date and time` });
          continue;
        }
        parsed = d;
        break;
      }
      case 'array': {
        if (!Array.isArray(raw)) {
          errors.push({ field, message: `${label} must be a list` });
          continue;
        }
        if (rule.maxItems && raw.length > rule.maxItems) {
          errors.push({ field, message: `${label} can have at most ${rule.maxItems} items` });
          continue;
        }
        parsed = raw;
        break;
      }
      case 'image': {
        if (typeof raw !== 'string') {
          errors.push({ field, message: `${label} must be an image` });
          continue;
        }
        const isDataUrl = IMAGE_DATA_URL.test(raw);
        const isLocalAsset = raw.startsWith('/images/');
        if (!isDataUrl && !isLocalAsset) {
          errors.push({ field, message: `${label} must be a JPG, PNG or WebP image` });
          continue;
        }
        if (isDataUrl && raw.length > 4_000_000) {
          errors.push({ field, message: `${label} is too large (maximum 3 MB)` });
          continue;
        }
        parsed = raw;
        break;
      }
      default: {
        parsed = raw;
      }
    }
    value[field] = parsed;
  }

  return { value, errors };
}

function middleware(sourceKey, schema, options) {
  return (req, _res, next) => {
    const { value, errors } = runValidation(req[sourceKey], schema, options);
    if (errors.length) {
      return next(new AppError(400, errors[0].message, 'VALIDATION_ERROR', errors));
    }
    req[sourceKey] = value;
    next();
  };
}

export const validateBody = (schema) => middleware('body', schema, { partial: false });
export const validatePatch = (schema) => middleware('body', schema, { partial: true });
export const validateQuery = (schema) => middleware('query', schema, { partial: false });

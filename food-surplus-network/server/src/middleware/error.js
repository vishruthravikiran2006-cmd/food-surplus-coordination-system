import { AppError } from '../utils/errors.js';
import { env } from '../config/env.js';

export function notFound(req, _res, next) {
  next(new AppError(404, `API route not found: ${req.method} ${req.originalUrl}`, 'NOT_FOUND'));
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, _next) {
  let status = err.status || err.statusCode || 500;
  let code = err.code || 'ERROR';
  let message = err.message || 'Something went wrong';
  let details = err.details;

  if (err.name === 'ValidationError' && err.errors) {
    status = 400;
    code = 'VALIDATION_ERROR';
    const list = Object.values(err.errors).map((e) => ({ field: e.path, message: e.message }));
    message = list[0]?.message || 'Invalid data';
    details = list;
  } else if (err.name === 'CastError') {
    status = 400;
    code = 'INVALID_ID';
    message = `Invalid value for ${err.path}`;
  } else if (err.code === 11000) {
    status = 409;
    code = 'DUPLICATE';
    const fields = Object.keys(err.keyPattern || err.keyValue || {});
    message = fields.length ? `A record with this ${fields.join(' / ')} already exists` : 'Duplicate record';
  } else if (err.type === 'entity.too.large') {
    status = 413;
    code = 'PAYLOAD_TOO_LARGE';
    message = 'The uploaded data is too large (maximum 6 MB). Please use a smaller photo.';
  } else if (err instanceof SyntaxError && 'body' in err) {
    status = 400;
    code = 'INVALID_JSON';
    message = 'The request body is not valid JSON';
  }

  if (status >= 500) {
    console.error(`[error] ${req.method} ${req.originalUrl}`, err);
    if (env.nodeEnv === 'production') {
      message = 'Something went wrong on our side. Please try again.';
      details = undefined;
    }
  }

  res.status(status).json({ error: { message, code, ...(details ? { details } : {}) } });
}

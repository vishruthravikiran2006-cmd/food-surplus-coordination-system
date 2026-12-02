import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { AppError } from '../utils/errors.js';
import User from '../models/User.js';

function extractToken(req) {
  const header = req.headers.authorization || '';
  return header.startsWith('Bearer ') ? header.slice(7).trim() : null;
}

async function loadUser(token) {
  let payload;
  try {
    payload = jwt.verify(token, env.jwtSecret);
  } catch (err) {
    const expired = err.name === 'TokenExpiredError';
    throw new AppError(
      401,
      expired ? 'Your session has expired. Please log in again.' : 'Invalid login token. Please log in again.',
      expired ? 'TOKEN_EXPIRED' : 'TOKEN_INVALID',
    );
  }
  const user = await User.findById(payload.sub);
  if (!user) throw new AppError(401, 'This account no longer exists. Please register again.', 'AUTH_INVALID');
  if (!user.isActive) throw new AppError(403, 'Your account has been deactivated by an administrator.', 'ACCOUNT_DISABLED');
  return user;
}

/** Requires a valid JWT and attaches the user document to req.user. */
export async function requireAuth(req, _res, next) {
  try {
    const token = extractToken(req);
    if (!token) throw new AppError(401, 'Please log in to continue.', 'AUTH_REQUIRED');
    req.user = await loadUser(token);
    next();
  } catch (err) {
    next(err);
  }
}

/** Attaches req.user when a token is present, but never rejects the request. */
export async function optionalAuth(req, _res, next) {
  try {
    const token = extractToken(req);
    if (token) req.user = await loadUser(token);
  } catch {
    req.user = undefined;
  }
  next();
}

/** Server-side role check. Roles are always enforced here, never only in the UI. */
export function requireRole(...roles) {
  return (req, _res, next) => {
    if (!req.user) return next(new AppError(401, 'Please log in to continue.', 'AUTH_REQUIRED'));
    if (!roles.includes(req.user.role)) {
      return next(
        new AppError(403, `This action is only available to ${roles.join(' / ')} accounts.`, 'FORBIDDEN'),
      );
    }
    next();
  };
}

export function signToken(user) {
  return jwt.sign({ sub: String(user._id), role: user.role }, env.jwtSecret, {
    expiresIn: env.jwtExpiresIn,
  });
}

import crypto from 'node:crypto';

/** Cryptographically random 6-digit pickup code (leading zeros allowed). */
export function generatePickupCode() {
  return crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');
}

export function isPickupCode(value) {
  return typeof value === 'string' && /^\d{6}$/.test(value);
}

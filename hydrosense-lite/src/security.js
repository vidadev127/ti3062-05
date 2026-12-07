import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
const params = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
export const token = () => randomBytes(32).toString('base64url');
export const usernamePattern = /^[a-z0-9._-]{3,40}$/;

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await derive(password, salt, 64, params);
  return 'scrypt-v1$' + salt.toString('hex') + '$' + key.toString('hex');
}

export async function verifyPassword(password, encoded) {
  if (typeof password !== 'string' || Buffer.byteLength(password) > 256) return false;
  if (typeof encoded !== 'string' || !/^scrypt-v1\$[a-f0-9]{32}\$[a-f0-9]{128}$/.test(encoded)) return false;
  const [, salt, digest] = encoded.split('$');
  const key = await derive(password, Buffer.from(salt, 'hex'), 64, params);
  return timingSafeEqual(key, Buffer.from(digest, 'hex'));
}

export function equalToken(actual, expected) {
  if (typeof actual !== 'string' || typeof expected !== 'string' || !/^[\w-]{43}$/.test(actual)) return false;
  const a = Buffer.from(actual), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

import { timingSafeEqual } from 'crypto';
import { addressOf, atLimit, overLimit } from './rate-limit';

// How many wrong passwords one address may send in an hour. Past that it is turned away whatever it sends.
const HOURLY_GUESSES = 10;

function isThePassword(password: string): boolean {
  // No password set on the server is nobody let in, not everybody.
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected) return false;
  const given = Buffer.from(password);
  const wanted = Buffer.from(expected);
  return given.length === wanted.length && timingSafeEqual(given, wanted);
}

/**
 * What to make of a request that asks to be let in as the admin with `password`: 'ok', 'wrong', or 'locked'
 * once its address has sent too many wrong ones this hour. The one check for every admin route
 * (app/api/admin, app/api/newsletter).
 */
export async function adminCheck(request: Request, password: unknown): Promise<'ok' | 'wrong' | 'locked'> {
  // Nothing sent is not a guess: a browser asks once with no password before it asks the admin for one.
  if (typeof password !== 'string' || !password) return 'wrong';

  const key = `${addressOf(request)}:admin`;
  if (await atLimit(key, HOURLY_GUESSES)) return 'locked';
  if (isThePassword(password)) return 'ok';
  await overLimit(key, HOURLY_GUESSES);
  return 'wrong';
}

export const LOCKED_MESSAGE = 'Too many wrong passwords. Try again in an hour.';

import { createHash } from 'crypto';
import { BlockList, isIP } from 'net';
import { sql } from './db';

// Cloudflare's own addresses (https://www.cloudflare.com/ips/). The site is behind Cloudflare, so these are
// where a visitor's request comes from by the time it reaches the site.
const CLOUDFLARE = new BlockList();
for (const range of [
  '173.245.48.0/20',
  '103.21.244.0/22',
  '103.22.200.0/22',
  '103.31.4.0/22',
  '141.101.64.0/18',
  '108.162.192.0/18',
  '190.93.240.0/20',
  '188.114.96.0/20',
  '197.234.240.0/22',
  '198.41.128.0/17',
  '162.158.0.0/15',
  '104.16.0.0/13',
  '104.24.0.0/14',
  '172.64.0.0/13',
  '131.0.72.0/22',
  '2400:cb00::/32',
  '2606:4700::/32',
  '2803:f800::/32',
  '2405:b500::/32',
  '2405:8100::/32',
  '2a06:98c0::/29',
  '2c0f:f248::/32',
]) {
  const [start, bits] = range.split('/');
  CLOUDFLARE.addSubnet(start, Number(bits), start.includes(':') ? 'ipv6' : 'ipv4');
}

/**
 * An address as the limiter counts it. An IPv6 visitor has a whole network to themselves (the address's first
 * half) and can change the second half at will, so the network is what is counted.
 */
function counted(address: string): string {
  // An IPv4 address written the IPv6 way is still that one address.
  const plain = address.replace(/^::ffff:(?=\d+\.\d+\.\d+\.\d+$)/i, '');
  if (isIP(plain) !== 6) return plain;

  // "::" stands for as many zeros as make the address eight groups long.
  const [head, tail] = plain.split('::');
  const start = head ? head.split(':') : [];
  const end = tail ? tail.split(':') : [];
  const groups = tail === undefined ? start : [...start, ...Array(8 - start.length - end.length).fill('0'), ...end];
  return `${groups.slice(0, 4).map((group) => parseInt(group, 16).toString(16)).join(':')}::/64`;
}

/**
 * The address a request came from, as the limiter knows it. What reaches the site comes from Cloudflare, with
 * the visitor's own address in a header (`cf-connecting-ip`). That header is believed only when the request
 * did come from Cloudflare: one sent straight to the host could say anything in it.
 */
export function addressOf(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  const from = forwarded ? forwarded.split(',')[0].trim() : 'unknown';
  const family = isIP(from);
  const viaCloudflare = family !== 0 && CLOUDFLARE.check(from, family === 6 ? 'ipv6' : 'ipv4');
  const visitor = request.headers.get('cf-connecting-ip')?.trim();
  return counted(viaCloudflare && visitor && isIP(visitor) ? visitor : from);
}

const hashOf = (key: string) => createHash('sha256').update(key).digest('hex');

/** How many requests `key` has had in the hour it is in, or null when it is not in one. */
async function countOf(hash: string): Promise<number | null> {
  const { rows } = await sql`
    SELECT count, reset_at FROM rate_limits
    WHERE ip_hash = ${hash} AND reset_at > NOW()
  `;
  return rows.length > 0 ? rows[0].count : null;
}

/** Whether `key` has already had `limit` requests in its hour. This one is not counted. */
export async function atLimit(key: string, limit: number): Promise<boolean> {
  const count = await countOf(hashOf(key));
  return count !== null && count >= limit;
}

/**
 * Whether `key` has already had `limit` requests in its hour. If not, this one is counted. A key is an
 * address, or an address and what it is doing ("1.2.3.4:hearts"), so each kind of request has a count of
 * its own. Only a hash of the key is kept.
 */
export async function overLimit(key: string, limit: number): Promise<boolean> {
  const hash = hashOf(key);
  const count = await countOf(hash);
  if (count !== null && count >= limit) return true;

  if (count === null) {
    // Start new window
    const resetAt = new Date(Date.now() + 3600000).toISOString(); // 1 hour from now
    await sql`
      INSERT INTO rate_limits (ip_hash, count, reset_at)
      VALUES (${hash}, 1, ${resetAt})
      ON CONFLICT (ip_hash) DO UPDATE
      SET count = 1, reset_at = ${resetAt}
    `;
  } else {
    // Increment count only
    await sql`
      UPDATE rate_limits
      SET count = count + 1
      WHERE ip_hash = ${hash}
    `;
  }
  return false;
}

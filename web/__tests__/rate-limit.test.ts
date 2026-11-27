import { describe, it, expect, vi, beforeEach } from 'vitest';

const { sqlMock } = vi.hoisted(() => ({ sqlMock: vi.fn() }));
vi.mock('@/lib/db', () => ({ sql: sqlMock }));

import { addressOf, atLimit, overLimit } from '@/lib/rate-limit';

// One of Cloudflare's own addresses, and one that is nobody's in particular.
const CLOUDFLARE = '172.70.38.15';
const ELSEWHERE = '203.0.113.9';

const from = (headers: Record<string, string>) => addressOf(new Request('https://simfonik.com/api/hearts', { headers }));
/** The statements run, each as one line of text. */
const ran = () => sqlMock.mock.calls.map(([strings]) => (strings as string[]).join('?').replace(/\s+/g, ' ').trim());

describe('the address a request is counted under', () => {
  it('is the visitor’s, not Cloudflare’s, for a request that came through Cloudflare', () => {
    expect(from({ 'x-forwarded-for': CLOUDFLARE, 'cf-connecting-ip': '198.51.100.7' })).toBe('198.51.100.7');
    // Two visitors through the same Cloudflare address are two addresses.
    expect(from({ 'x-forwarded-for': CLOUDFLARE, 'cf-connecting-ip': '198.51.100.8' })).toBe('198.51.100.8');
  });

  it('does not believe a visitor’s address said by a request that went round Cloudflare', () => {
    expect(from({ 'x-forwarded-for': ELSEWHERE, 'cf-connecting-ip': '198.51.100.7' })).toBe(ELSEWHERE);
  });

  it('is where the request came from when nothing says more, or what is said is no address', () => {
    expect(from({ 'x-forwarded-for': CLOUDFLARE })).toBe(CLOUDFLARE);
    expect(from({ 'x-forwarded-for': CLOUDFLARE, 'cf-connecting-ip': 'not-an-address' })).toBe(CLOUDFLARE);
    expect(from({ 'x-forwarded-for': ELSEWHERE })).toBe(ELSEWHERE);
    expect(from({})).toBe('unknown');
  });

  it('knows Cloudflare by its IPv6 addresses too', () => {
    expect(from({ 'x-forwarded-for': '2606:4700:10::6816:1', 'cf-connecting-ip': '198.51.100.7' })).toBe('198.51.100.7');
  });

  it('counts an IPv6 visitor by their network, however they change the rest of the address', () => {
    const visitor = (address: string) => from({ 'x-forwarded-for': CLOUDFLARE, 'cf-connecting-ip': address });
    expect(visitor('2001:db8:85a3:12:1111:2222:3333:4444')).toBe('2001:db8:85a3:12::/64');
    expect(visitor('2001:db8:85a3:12:aaaa:bbbb:cccc:dddd')).toBe('2001:db8:85a3:12::/64');
    // Written short, with the zeros left out, on either side of the half that counts.
    expect(visitor('2001:db8:85a3:12::1')).toBe('2001:db8:85a3:12::/64');
    expect(visitor('2001:0DB8::1:2:3:4:5')).toBe('2001:db8:0:1::/64');
    expect(visitor('2001:db8::1')).toBe('2001:db8:0:0::/64');
    // Another network is another visitor.
    expect(visitor('2001:db8:85a3:13::1')).toBe('2001:db8:85a3:13::/64');
  });

  it('takes an IPv4 address written the IPv6 way as that address', () => {
    expect(from({ 'x-forwarded-for': '::ffff:203.0.113.9' })).toBe(ELSEWHERE);
  });
});

describe('the count kept for a key', () => {
  beforeEach(() => {
    sqlMock.mockReset();
    sqlMock.mockResolvedValue({ rows: [] });
  });

  const hour = () => ({ rows: [{ count: 3, reset_at: new Date(Date.now() + 60_000).toISOString() }] });

  it('is looked at without being added to', async () => {
    sqlMock.mockResolvedValueOnce(hour());
    expect(await atLimit('1.2.3.4:admin', 3)).toBe(true);
    sqlMock.mockResolvedValueOnce(hour());
    expect(await atLimit('1.2.3.4:admin', 4)).toBe(false);
    expect(await atLimit('1.2.3.4:admin', 1)).toBe(false);
    expect(ran().every((statement) => statement.startsWith('SELECT'))).toBe(true);
  });

  it('is started by the first request of an hour and added to by the next, until the limit', async () => {
    expect(await overLimit('1.2.3.4', 5)).toBe(false);
    expect(ran()[1]).toMatch(/^INSERT INTO rate_limits/);

    sqlMock.mockClear();
    sqlMock.mockResolvedValueOnce(hour());
    expect(await overLimit('1.2.3.4', 5)).toBe(false);
    expect(ran()[1]).toMatch(/^UPDATE rate_limits SET count = count \+ 1/);

    sqlMock.mockClear();
    sqlMock.mockResolvedValueOnce(hour());
    expect(await overLimit('1.2.3.4', 3)).toBe(true);
    expect(ran()).toHaveLength(1);
  });

  it('keeps a hash of the key, never the key', async () => {
    await overLimit('1.2.3.4:hearts', 5);
    for (const [, ...values] of sqlMock.mock.calls) {
      expect(values).not.toContain('1.2.3.4:hearts');
      expect(values[0]).toMatch(/^[0-9a-f]{64}$/);
    }
  });
});

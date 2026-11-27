import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { sqlMock } = vi.hoisted(() => ({ sqlMock: vi.fn() }));
vi.mock('@/lib/db', () => ({ sql: sqlMock }));

import { adminCheck } from '@/lib/admin';

const ADMIN_PW = 'correct-horse-battery-staple';
const request = () => new Request('https://simfonik.com/api/newsletter/segments', { headers: { 'x-forwarded-for': '203.0.113.9' } });
/** The statements run, each as one line of text. */
const ran = () => sqlMock.mock.calls.map(([strings]) => (strings as string[]).join('?').replace(/\s+/g, ' ').trim());
/** The address has sent this many wrong passwords in the hour. */
const guessed = (count: number) => sqlMock.mockResolvedValue({ rows: [{ count, reset_at: new Date(Date.now() + 60_000).toISOString() }] });

beforeEach(() => {
  vi.stubEnv('ADMIN_PASSWORD', ADMIN_PW);
  sqlMock.mockReset();
  sqlMock.mockResolvedValue({ rows: [] });
});

afterEach(() => vi.unstubAllEnvs());

describe('the admin’s password', () => {
  it('lets the admin in, and counts nothing against them', async () => {
    expect(await adminCheck(request(), ADMIN_PW)).toBe('ok');
    expect(ran().every((statement) => statement.startsWith('SELECT'))).toBe(true);
  });

  it('refuses a wrong one and counts the guess', async () => {
    expect(await adminCheck(request(), 'wrong')).toBe('wrong');
    expect(await adminCheck(request(), `${ADMIN_PW}x`)).toBe('wrong');
    expect(ran().filter((statement) => statement.startsWith('INSERT INTO rate_limits'))).toHaveLength(2);
  });

  it('turns an address away after ten wrong ones in an hour, the right password included', async () => {
    guessed(9);
    expect(await adminCheck(request(), ADMIN_PW)).toBe('ok');
    guessed(10);
    expect(await adminCheck(request(), ADMIN_PW)).toBe('locked');
    expect(await adminCheck(request(), 'wrong')).toBe('locked');
  });

  it.each([undefined, null, '', 42, { password: ADMIN_PW }])('takes %j for no password: refused, and not a guess', async (nothing) => {
    expect(await adminCheck(request(), nothing)).toBe('wrong');
    expect(sqlMock).not.toHaveBeenCalled();
  });

  it.each([undefined, ''])('lets nobody in when the server has none set (%j)', async (unset) => {
    vi.stubEnv('ADMIN_PASSWORD', unset as string);
    expect(await adminCheck(request(), undefined)).toBe('wrong');
    expect(await adminCheck(request(), '')).toBe('wrong');
    expect(await adminCheck(request(), 'undefined')).toBe('wrong');
  });
});

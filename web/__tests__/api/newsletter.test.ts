import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { sqlMock, resendMock } = vi.hoisted(() => {
  // Read when the signup route is loaded.
  process.env.RESEND_NEWSLETTER_SEGMENT_ID = 'the-list';
  return {
    sqlMock: vi.fn(),
    resendMock: { contact: vi.fn(), broadcast: vi.fn(), segments: vi.fn() },
  };
});

vi.mock('@/lib/db', () => ({ sql: sqlMock }));
vi.mock('resend', () => ({
  Resend: class {
    contacts = { create: resendMock.contact };
    broadcasts = { create: resendMock.broadcast };
    segments = { list: resendMock.segments };
  },
}));

import { POST as signUp } from '@/app/api/newsletter/route';
import { POST as broadcast } from '@/app/api/newsletter/broadcast/route';
import { GET as preview } from '@/app/api/newsletter/preview/route';
import { GET as segments } from '@/app/api/newsletter/segments/route';

const ADMIN_PW = 'correct-horse-battery-staple';
const TAPE = 'dj-greg-j-1992-rave-jams';

const post = (path: string, body: unknown) =>
  new Request(`https://simfonik.com/api/newsletter${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
/** The address has had this many of whatever is being limited in the hour. */
const counted = (count: number) => sqlMock.mockResolvedValue({ rows: [{ count, reset_at: new Date(Date.now() + 60_000).toISOString() }] });

beforeEach(() => {
  vi.stubEnv('ADMIN_PASSWORD', ADMIN_PW);
  sqlMock.mockReset();
  sqlMock.mockResolvedValue({ rows: [] });
  for (const mock of Object.values(resendMock)) mock.mockReset();
  resendMock.contact.mockResolvedValue({ error: null });
  resendMock.broadcast.mockResolvedValue({ data: { id: 'b1' }, error: null });
  resendMock.segments.mockResolvedValue({ data: { data: [{ id: 's1', name: 'Everyone', created_at: 'd' }] }, error: null });
});

afterEach(() => vi.unstubAllEnvs());

describe('POST /api/newsletter', () => {
  it('adds an address to the list', async () => {
    expect((await signUp(post('', { email: 'Raver@Example.com' }))).status).toBe(200);
    expect(resendMock.contact).toHaveBeenCalledWith({ email: 'raver@example.com', segments: [{ id: 'the-list' }] });
  });

  it.each([
    ['none', {}],
    ['one that is not text', { email: ['raver@example.com'] }],
    ['one that is no address', { email: 'raver' }],
    ['one longer than an address can be', { email: `${'a'.repeat(250)}@example.com` }],
  ])('refuses an address when it is %s, without asking the database', async (_what, body) => {
    expect((await signUp(post('', body))).status).toBe(400);
    expect(sqlMock).not.toHaveBeenCalled();
    expect(resendMock.contact).not.toHaveBeenCalled();
  });

  it('adds no more than five from one address in an hour', async () => {
    counted(4);
    expect((await signUp(post('', { email: 'raver@example.com' }))).status).toBe(200);

    resendMock.contact.mockClear();
    counted(5);
    const res = await signUp(post('', { email: 'raver@example.com' }));
    expect(res.status).toBe(429);
    expect((await res.json()).error).toMatch(/too many/i);
    expect(resendMock.contact).not.toHaveBeenCalled();
  });

  it('keeps a name to a hundred characters', async () => {
    await signUp(post('', { email: 'raver@example.com', firstName: 'n'.repeat(500) }));
    expect(resendMock.contact.mock.calls[0][0].firstName).toHaveLength(100);
  });
});

describe('GET /api/newsletter/preview', () => {
  const page = async (message: string) =>
    (await preview(new Request(`https://simfonik.com/api/newsletter/preview?tapeId=${TAPE}&message=${encodeURIComponent(message)}`))).text();

  it('shows the note as the text it is, whatever is put in the address', async () => {
    const html = await page('<script>alert(document.domain)</script><img src=x onerror=alert(1)>');
    expect(html).not.toContain('<script>alert');
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&lt;script&gt;alert(document.domain)&lt;/script&gt;&lt;img src=x onerror=alert(1)&gt;');
  });

  it('still breaks the note’s lines', async () => {
    expect(await page('First line\nR&B, "quoted"')).toContain('First line<br>R&amp;B, &quot;quoted&quot;');
  });
});

describe('POST /api/newsletter/broadcast', () => {
  const send = (body: Record<string, unknown>) => broadcast(post('/broadcast', { tapeId: TAPE, segmentId: 's1', ...body }));

  it('sends to the list for the admin, the note as text', async () => {
    const res = await send({ adminPassword: ADMIN_PW, message: 'Found in a <box> & cleaned up' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, broadcastId: 'b1' });
    expect(resendMock.broadcast).toHaveBeenCalledOnce();
    expect(resendMock.broadcast.mock.calls[0][0].html).toContain('Found in a &lt;box&gt; &amp; cleaned up');
  });

  it('sends nothing for a wrong password, or for none', async () => {
    expect((await send({ adminPassword: 'wrong' })).status).toBe(401);
    expect((await send({})).status).toBe(401);
    expect(resendMock.broadcast).not.toHaveBeenCalled();
  });

  it.each([undefined, ''])('sends nothing when the server has no password set (%j), whatever is sent', async (unset) => {
    vi.stubEnv('ADMIN_PASSWORD', unset as string);
    expect((await send({})).status).toBe(401);
    expect((await send({ adminPassword: '' })).status).toBe(401);
    expect((await send({ adminPassword: null })).status).toBe(401);
    expect(resendMock.broadcast).not.toHaveBeenCalled();
  });

  it('turns an address away after ten wrong passwords in an hour, the right one included', async () => {
    counted(10);
    const res = await send({ adminPassword: ADMIN_PW });
    expect(res.status).toBe(429);
    expect(resendMock.broadcast).not.toHaveBeenCalled();
  });
});

describe('GET /api/newsletter/segments', () => {
  const list = (password?: string) =>
    segments(new Request('https://simfonik.com/api/newsletter/segments', { headers: password === undefined ? {} : { 'x-admin-password': password } }));

  it('lists the segments for the admin', async () => {
    const res = await list(ADMIN_PW);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ segments: [{ id: 's1', name: 'Everyone' }] });
  });

  it('refuses a wrong password, or none', async () => {
    expect((await list('wrong')).status).toBe(401);
    expect((await list()).status).toBe(401);
    expect(resendMock.segments).not.toHaveBeenCalled();
  });

  it('turns an address away after ten wrong passwords in an hour, and says so', async () => {
    counted(10);
    const res = await list(ADMIN_PW);
    expect(res.status).toBe(429);
    expect((await res.json()).error).toBe('Too many wrong passwords. Try again in an hour.');
    expect(resendMock.segments).not.toHaveBeenCalled();
  });
});

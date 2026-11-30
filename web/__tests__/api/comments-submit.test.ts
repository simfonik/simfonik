import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mocks must be set up before importing the route handler. vi.mock is
// hoisted above the file, so top-level consts in the factory aren't
// initialized yet — vi.hoisted is the canonical workaround.
const { sqlMock, sendCommentNotificationMock, revalidateTagMock } = vi.hoisted(() => ({
  sqlMock: vi.fn(),
  revalidateTagMock: vi.fn(),
  sendCommentNotificationMock: vi.fn(),
}));

vi.mock('@/lib/db', () => ({ sql: sqlMock }));
vi.mock('next/cache', () => ({ revalidateTag: revalidateTagMock, unstable_cache: (fn: unknown) => fn }));
vi.mock('@/lib/email', () => ({ sendCommentNotification: sendCommentNotificationMock }));

import { POST } from '@/app/api/comments/submit/route';

function makeRequest(body: unknown, headers: Record<string, string> = {}) {
  return new Request('https://simfonik.com/api/comments/submit', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  sqlMock.mockReset();
  revalidateTagMock.mockReset();
  sendCommentNotificationMock.mockReset();
  sendCommentNotificationMock.mockResolvedValue(undefined);
  // Default: no existing rate-limit row, all subsequent writes succeed.
  sqlMock.mockResolvedValue({ rows: [] });
});

const validBody = {
  tapeId: 'some-tape',
  authorName: 'Alice',
  authorEmail: 'alice@example.com',
  content: 'A real comment that is well over ten characters long.',
  website: '',
};

describe('POST /api/comments/submit', () => {
  it('accepts a valid comment, inserts it, and fires the notification', async () => {
    const res = await POST(makeRequest(validBody));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toEqual({ success: true, message: 'Comment posted' });
    expect(sendCommentNotificationMock).toHaveBeenCalledOnce();
    expect(revalidateTagMock).toHaveBeenCalledWith('comments', { expire: 0 });
  });

  it('rejects when the honeypot field is filled (bot signal)', async () => {
    const res = await POST(makeRequest({ ...validBody, website: 'http://spam.example' }));
    expect(res.status).toBe(400);
    expect(sendCommentNotificationMock).not.toHaveBeenCalled();
  });

  it('rejects when content is shorter than 10 chars', async () => {
    const res = await POST(makeRequest({ ...validBody, content: 'short' }));
    expect(res.status).toBe(400);
  });

  it('rejects when content is whitespace-only', async () => {
    const res = await POST(makeRequest({ ...validBody, content: '          ' }));
    expect(res.status).toBe(400);
  });

  it('rejects when content exceeds 5000 chars', async () => {
    const res = await POST(makeRequest({ ...validBody, content: 'a'.repeat(5001) }));
    expect(res.status).toBe(400);
  });

  it('rejects when tapeId is missing', async () => {
    const res = await POST(makeRequest({ ...validBody, tapeId: '' }));
    expect(res.status).toBe(400);
  });

  it('returns 429 when the IP has hit the rate limit', async () => {
    // First sql call is the rate-limit lookup. Return a row with count=5
    // and a future reset_at to trigger the limit branch.
    const future = new Date(Date.now() + 60_000).toISOString();
    sqlMock.mockResolvedValueOnce({ rows: [{ count: 5, reset_at: future }] });
    const res = await POST(makeRequest(validBody));
    expect(res.status).toBe(429);
    expect(sendCommentNotificationMock).not.toHaveBeenCalled();
    expect(revalidateTagMock).not.toHaveBeenCalled();
  });

  describe('a post of track IDs, in the site’s own form for a side the tape has', () => {
    const ids = { ...validBody, tapeId: 'dj-greg-j-1992-rave-jams', content: '[1:31:02] Wax Doctor - A New Direction' };
    const future = () => new Date(Date.now() + 60_000).toISOString();
    /** The address's key in the rate limiter, as the route looked it up. */
    const key = () => sqlMock.mock.calls[0][1] as string;

    it('is counted apart from talk, and allowed more of in an hour', async () => {
      // Five in the hour refuses talk; a visitor naming tracks one at a time has only begun.
      sqlMock.mockResolvedValueOnce({ rows: [{ count: 5, reset_at: future() }] });
      expect((await POST(makeRequest(ids))).status).toBe(200);
      const idsKey = key();

      sqlMock.mockClear();
      await POST(makeRequest(validBody));
      expect(key()).not.toBe(idsKey);

      sqlMock.mockResolvedValueOnce({ rows: [{ count: 60, reset_at: future() }] });
      expect((await POST(makeRequest(ids))).status).toBe(429);
    });

    it('sends no notification: a sitting is many of them', async () => {
      expect((await POST(makeRequest(ids))).status).toBe(200);
      expect(sendCommentNotificationMock).not.toHaveBeenCalled();
      expect(revalidateTagMock).toHaveBeenCalledWith('comments', { expire: 0 });
    });

    it('is not taken with a web address in a name, and nothing is written', async () => {
      for (const content of ['[1:31:02] Wax Doctor - cheap pills at pills.com', '[1:31:02] http://spam.example - A New Direction', '[1:31:02] Wax Doctor - A New Direction [was www.spam - x]']) {
        sqlMock.mockClear();
        const res = await POST(makeRequest({ ...ids, content }));
        expect(res.status, content).toBe(400);
        expect((await res.json()).error).toBe('Track IDs can’t include links.');
        expect(sqlMock.mock.calls.some((call) => call[0].join('').includes('INSERT INTO comments')), content).toBe(false);
      }
      // Talk may have one, as it always could: that is moderated as talk is.
      sqlMock.mockClear();
      expect((await POST(makeRequest({ ...validBody, content: 'Full tracklist is at https://example.com/list if anyone wants it.' }))).status).toBe(200);
      expect(sendCommentNotificationMock).toHaveBeenCalled();
    });

    it('is talk like any other when it isn’t all IDs, or is for a side the tape hasn’t got', async () => {
      for (const content of ['[1:31:02] Wax Doctor - A New Direction\nwhat a tune', '[C 1:31:02] Wax Doctor - A New Direction']) {
        sendCommentNotificationMock.mockClear();
        sqlMock.mockReset();
        sqlMock.mockResolvedValue({ rows: [] });
        sqlMock.mockResolvedValueOnce({ rows: [{ count: 5, reset_at: future() }] });
        expect((await POST(makeRequest({ ...ids, content }))).status, content).toBe(429);
        expect(sendCommentNotificationMock).not.toHaveBeenCalled();
      }
      expect((await POST(makeRequest({ ...ids, content: '[1:31:02] Wax Doctor - A New Direction\nwhat a tune' }))).status).toBe(200);
      expect(sendCommentNotificationMock).toHaveBeenCalledOnce();
    });
  });

  it('still succeeds (200) if the notification email throws', async () => {
    sendCommentNotificationMock.mockRejectedValueOnce(new Error('Resend down'));
    const res = await POST(makeRequest(validBody));
    // Note: current implementation `await`s the notification but the
    // notification function catches its own errors, so this should still
    // succeed. If the implementation regresses to letting errors bubble,
    // this test will fail.
    expect(res.status).toBe(200);
  });
});

describe('a comment pasted with line ends that are not line feeds', () => {
  it('is kept with real ones', async () => {
    const [separator, paragraph] = [String.fromCharCode(0x2028), String.fromCharCode(0x2029)];
    const res = await POST(makeRequest({ ...validBody, content: `Tracklist${paragraph}0:21 Alpha - One${separator}2:12 Bravo - Two\r\n3:54 Charlie - Three\r5:00 Delta - Four` }));
    expect(res.status).toBe(200);
    const insert = sqlMock.mock.calls.find((call) => call[0].join('').includes('INSERT INTO comments')) as unknown[];
    expect(insert).toContain('Tracklist\n0:21 Alpha - One\n2:12 Bravo - Two\n3:54 Charlie - Three\n5:00 Delta - Four');
  });
});

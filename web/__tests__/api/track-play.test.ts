import { describe, it, expect, vi, beforeEach } from 'vitest';

const { sqlMock } = vi.hoisted(() => ({ sqlMock: vi.fn() }));
vi.mock('@/lib/db', () => ({ sql: sqlMock }));
vi.mock('@/lib/data', () => ({
  getTapeById: (id: string) => (id === 'some-tape' ? { id, sides: [{ position: 'A' }, { position: 'B' }] } : undefined),
}));

import { POST } from '@/app/api/track-play/route';

function makeRequest(body: unknown) {
  return new Request('https://simfonik.com/api/track-play', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

/** The statements the route ran, each as one line of text. */
const ran = () => sqlMock.mock.calls.map(([strings]) => (strings as string[]).join('?').replace(/\s+/g, ' ').trim());
const saved = () => ran().filter((statement) => statement.startsWith('INSERT INTO plays'));

beforeEach(() => {
  sqlMock.mockReset();
  sqlMock.mockResolvedValue({ rows: [] });
});

describe('POST /api/track-play', () => {
  it('accepts a valid play and records it', async () => {
    const res = await POST(makeRequest({ tapeId: 'some-tape', sidePosition: 'A' }));
    expect(res.status).toBe(200);
    expect(saved()).toHaveLength(1);
  });

  it.each([
    ['no tape', { sidePosition: 'A' }],
    ['no side', { tapeId: 'some-tape' }],
    ['a tape that does not exist', { tapeId: 'no-such-tape', sidePosition: 'A' }],
    ['a side the tape does not have', { tapeId: 'some-tape', sidePosition: 'C' }],
    ['a tape that is not a name', { tapeId: { id: 'some-tape' }, sidePosition: 'A' }],
  ])('refuses a play with %s without asking the database', async (_what, body) => {
    const res = await POST(makeRequest(body));
    expect(res.status).toBe(400);
    expect(sqlMock).not.toHaveBeenCalled();
  });

  it('stops counting an address’s plays after sixty in an hour', async () => {
    const hour = (count: number) => ({ rows: [{ count, reset_at: new Date(Date.now() + 60_000).toISOString() }] });

    sqlMock.mockResolvedValueOnce(hour(59));
    expect((await POST(makeRequest({ tapeId: 'some-tape', sidePosition: 'B' }))).status).toBe(200);
    expect(saved()).toHaveLength(1);

    sqlMock.mockClear();
    sqlMock.mockResolvedValueOnce(hour(60));
    expect((await POST(makeRequest({ tapeId: 'some-tape', sidePosition: 'B' }))).status).toBe(429);
    expect(saved()).toHaveLength(0);
  });
});

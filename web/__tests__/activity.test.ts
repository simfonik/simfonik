import { describe, expect, it } from 'vitest';
import { entries, paged, shown, threads, tracksFound, viewed, type Entry, type Post } from '@/lib/activity';
import { composeId, composeRemoval } from '@/lib/track-ids/compose';

const NOW = Date.parse('2026-11-29T12:00:00Z');
const HOUR = 3_600_000;
const ago = (hours: number) => new Date(NOW - hours * HOUR).toISOString();

const TAPE_1 = 'mark-farina-derrick-carter-tape-1';
const RAVE_JAMS = 'dj-greg-j-1992-rave-jams';
const GARDEN = 'american-thomas-the-garden';

const id = (time: number, position: string | null = 'A', artist = 'Candle', title = 'The Music Machine') => composeId({ position, time, artist, title });
let next = 0;
const post = (tape_id: string, author_name: string, hours: number, content: string): Post => ({ id: ++next, tape_id, author_name, content, created_at: ago(hours) });

describe('everything that has happened', () => {
  it('is each comment, and each sitting of IDs as one thing, the newest first', () => {
    const said = post(TAPE_1, 'Dazzler', 5, 'What a tape.');
    const first = post(TAPE_1, 'Josh McClintock', 20, [id(60), id(120)].join('\n'));
    const second = post(TAPE_1, 'Josh McClintock', 10, id(180));
    const other = post(GARDEN, 'simfonik', 1, id(60));
    expect(entries([first, said, other, second])).toEqual([
      { posts: [other.id], tape_id: GARDEN, author: 'simfonik', at: ago(1), count: 1 },
      { posts: [said.id], tape_id: TAPE_1, author: 'Dazzler', at: ago(5), count: null },
      // One sitting, told at the time of its newest post, with the posts it was read from newest first.
      { posts: [second.id, first.id], tape_id: TAPE_1, author: 'Josh McClintock', at: ago(10), count: 3 },
    ]);
  });

  it('begins another sitting when more than twelve hours lie between two posts', () => {
    const all = entries([post(TAPE_1, 'simfonik', 1, id(60)), post(TAPE_1, 'simfonik', 14, id(120)), post(TAPE_1, 'simfonik', 25, id(180))]);
    expect(all.map((entry) => [entry.at, entry.count])).toEqual([
      [ago(1), 1],
      [ago(14), 2],
    ]);
  });

  it('counts an ID posted again at the same place once, and leaves out a sitting with nothing left standing', () => {
    const corrected = entries([post(TAPE_1, 'simfonik', 2, id(60)), post(TAPE_1, 'simfonik', 1, id(60, 'A', 'Candle', 'The Music Machine (Remix)'))]);
    expect(corrected.map((entry) => entry.count)).toEqual([1]);
    expect(entries([post(TAPE_1, 'simfonik', 2, id(60)), post(TAPE_1, 'simfonik', 1, composeRemoval({ position: 'A', time: 60 }))])).toEqual([]);
  });

  it('leaves out a tape the archive does not have', () => {
    expect(entries([post('no-such-tape', 'simfonik', 1, 'Hello.')])).toEqual([]);
  });
});

const entry = (n: number, tape: string, hours: number, count: number | null = null): Entry => ({ posts: [n], tape_id: tape, author: 'simfonik', at: ago(hours), count });

describe('the three views', () => {
  const all = [entry(1, TAPE_1, 1, 3), entry(2, TAPE_1, 2), entry(3, GARDEN, 3, 1)];
  it('are everything, the comments alone, and the track IDs alone', () => {
    expect(viewed(all, 'all')).toEqual(all);
    expect(viewed(all, 'comments').map((e) => e.posts[0])).toEqual([2]);
    expect(viewed(all, 'ids').map((e) => e.posts[0])).toEqual([1, 3]);
  });
});

describe('a tape told once', () => {
  it('gathers what happened on it while no more than a day lies between one thing and the next', () => {
    const gathered = threads([entry(1, TAPE_1, 1, 3), entry(2, GARDEN, 2, 1), entry(3, TAPE_1, 20), entry(4, TAPE_1, 43), entry(5, TAPE_1, 70, 2)]);
    expect(gathered.map((thread) => [thread.tape_id, thread.entries.map((e) => e.posts[0])])).toEqual([
      [TAPE_1, [1, 3, 4]],
      [GARDEN, [2]],
      // More than a day before the one before it: the tape is told again, further down.
      [TAPE_1, [5]],
    ]);
  });
});

describe('a page of the list', () => {
  const rows = Array.from({ length: 45 }, (_, i) => i);
  it('is twenty rows, and says which page it is of how many', () => {
    expect(paged(rows, 1)).toEqual({ rows: rows.slice(0, 20), page: 1, total: 3 });
    expect(paged(rows, 3)).toEqual({ rows: rows.slice(40), page: 3, total: 3 });
  });

  it('is the nearest page there is when the one asked for is not there', () => {
    expect(paged(rows, 9).page).toBe(3);
    expect(paged(rows, 0).page).toBe(1);
    expect(paged(rows, NaN).page).toBe(1);
    expect(paged([], 2)).toEqual({ rows: [], page: 1, total: 1 });
  });
});

describe('the tracks a sitting named', () => {
  it('are in the tape’s order with the side said, whatever order they were posted in', () => {
    const newest = [id(300, 'B', 'Sasha', 'Sasha’s Madness'), id(30, 'A', 'Bass Hit', 'Hey')].join('\n');
    const older = id(120, 'A', 'Todd Terry', 'Desire');
    expect(tracksFound([newest, older], TAPE_1)).toEqual([
      { at: 'A 0:30', name: 'Bass Hit — Hey' },
      { at: 'A 2:00', name: 'Todd Terry — Desire' },
      { at: 'B 5:00', name: 'Sasha — Sasha’s Madness' },
    ]);
  });

  it('have no side said on a tape with one side', () => {
    expect(tracksFound([id(65, null, 'Aerosmith', 'Back In The Saddle')], RAVE_JAMS)).toEqual([{ at: '1:05', name: 'Aerosmith — Back In The Saddle' }]);
  });

  it('take the newest word on a place, and leave out a place cleared afterwards and an ID with no name', () => {
    const newest = [id(60, 'A', 'Candle', 'The Music Machine (Remix)'), composeRemoval({ position: 'A', time: 120 })].join('\n');
    const older = [id(60), id(120, 'A', 'Wrong', 'Guess'), id(180, 'A', '', '')].join('\n');
    expect(tracksFound([newest, older], TAPE_1)).toEqual([{ at: 'A 1:00', name: 'Candle — The Music Machine (Remix)' }]);
  });
});

describe('a thread as the page shows it', () => {
  it('has the tape’s DJs, title, year and cover, what a comment says, and the first three tracks of a sitting', () => {
    const contents = new Map([
      [1, '  Thanks bro, enjoy!  '],
      [2, [id(60), id(120, 'A', 'Bass Hit', 'Hey')].join('\n')],
      [3, [id(180, 'A', 'Todd Terry', 'Desire'), id(240, 'A', 'Sasha', 'Sasha’s Madness')].join('\n')],
    ]);
    const thread = shown({ tape_id: TAPE_1, entries: [entry(1, TAPE_1, 1), { ...entry(2, TAPE_1, 2, 4), posts: [2, 3] }] }, contents)!;
    expect(thread).toMatchObject({ tape_id: TAPE_1, heading: 'DJ Mark Farina, Derrick Carter — Tape 1', year: '1993' });
    expect(thread.cover).toMatch(/^\/media\/tapes\/mark-farina-derrick-carter-tape-1\//);
    expect(thread.told).toEqual([
      { key: 1, author: 'simfonik', at: ago(1), href: `/tapes/${TAPE_1}#comments`, text: 'Thanks bro, enjoy!' },
      {
        key: 2,
        author: 'simfonik',
        at: ago(2),
        href: `/tapes/${TAPE_1}#tracklist`,
        count: 4,
        tracks: [
          { at: 'A 1:00', name: 'Candle — The Music Machine' },
          { at: 'A 2:00', name: 'Bass Hit — Hey' },
          { at: 'A 3:00', name: 'Todd Terry — Desire' },
        ],
      },
    ]);
  });

  it('is nothing for a tape the archive does not have', () => {
    expect(shown({ tape_id: 'no-such-tape', entries: [entry(1, 'no-such-tape', 1)] }, new Map())).toBeNull();
  });
});

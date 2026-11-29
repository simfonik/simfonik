import { describe, expect, it } from 'vitest';
import { PHONE_ROWS, credits, heldRows, newestIsIds, tapeNews, type Posted, type TapeNews } from '@/lib/recent-activity';
import { composeId, composeRemoval } from '@/lib/track-ids/compose';

const NOW = Date.parse('2026-11-29T12:00:00Z');
const HOUR = 3_600_000;
const ago = (hours: number) => new Date(NOW - hours * HOUR).toISOString();

const FESTER = 'dj-trance-fester-vol-1';
const TAPE_1 = 'mark-farina-derrick-carter-tape-1';
const RAVE_JAMS = 'dj-greg-j-1992-rave-jams';
const OM_LABS = 'om-labs-sessions-7-18-92';

const id = (time: number, position: string | null = 'A') => composeId({ position, time, artist: 'Candle', title: 'The Music Machine' });
const post = (tape_id: string, author_name: string, hours: number, content: string): Posted => ({ tape_id, author_name, content, created_at: ago(hours) });

describe('what is new on the tapes', () => {
  it('tells a tape once, with its IDs and its comments counted apart and whose each is', () => {
    const [tape, ...rest] = tapeNews(
      [
        post(TAPE_1, 'Josh McClintock', 20, [id(60), id(120), id(180)].join('\n')),
        post(TAPE_1, 'simfonik', 3, id(240)),
        post(TAPE_1, 'Josh McClintock', 30, id(300, 'B')),
        post(TAPE_1, 'Dazzler', 5, 'What a tape.'),
        post(TAPE_1, 'Dazzler', 6, 'I had this one.'),
      ],
      NOW,
    );
    expect(rest).toEqual([]);
    expect(tape).toMatchObject({ tape_id: TAPE_1, title: 'Tape 1', djs: 'DJ Mark Farina, Derrick Carter', ids: 5, comments: 2, at: ago(3), found: ago(3), talked: ago(5) });
    // Whoever added most of the IDs is named first, though the other added last.
    expect(tape.idPeople).toEqual(['Josh McClintock', 'simfonik']);
    expect(tape.commentPeople).toEqual(['Dazzler']);
  });

  it('puts the tapes newest first, and names two DJs of three', () => {
    const tapes = tapeNews([post(FESTER, 'simfonik', 30, id(60)), post(OM_LABS, 'simfonik', 2, 'Hello.'), post(RAVE_JAMS, 'Dazzler', 10, id(60, null))], NOW);
    expect(tapes.map((tape) => tape.tape_id)).toEqual([OM_LABS, RAVE_JAMS, FESTER]);
    expect(tapes[0].djs).toBe('Jon Williams, Wade Randolph Hampton, …');
  });

  it('leaves out what is older than nine days, a tape the archive does not have, and a post that only takes a mark away', () => {
    const tapes = tapeNews(
      [
        post(FESTER, 'simfonik', 9 * 24 + 1, id(60)),
        post('no-such-tape', 'simfonik', 1, 'Hello.'),
        post(TAPE_1, 'simfonik', 1, composeRemoval({ position: 'A', time: 60 })),
        post(RAVE_JAMS, 'simfonik', 9 * 24 - 1, 'Still news.'),
      ],
      NOW,
    );
    expect(tapes.map((tape) => tape.tape_id)).toEqual([RAVE_JAMS]);
  });

  it('counts the IDs a post adds and not the marks it takes away', () => {
    const [tape] = tapeNews([post(TAPE_1, 'simfonik', 1, [id(60), composeRemoval({ position: 'A', time: 90 }), id(120)].join('\n'))], NOW);
    expect(tape.ids).toBe(2);
  });

  it('counts an ID posted again at the same place once: the second is a correction', () => {
    const [tape] = tapeNews([post(TAPE_1, 'Josh McClintock', 2, id(60)), post(TAPE_1, 'Josh McClintock', 1, id(60)), post(TAPE_1, 'Josh McClintock', 3, id(120))], NOW);
    expect(tape).toMatchObject({ ids: 2, found: ago(1) });
  });

  it('does not count an ID its writer took away afterwards, and a tape with nothing left standing has no news', () => {
    const taken = [post(TAPE_1, 'simfonik', 5, id(60)), post(TAPE_1, 'simfonik', 1, composeRemoval({ position: 'A', time: 60 }))];
    expect(tapeNews(taken, NOW)).toEqual([]);
    const [tape] = tapeNews([...taken, post(TAPE_1, 'Dazzler', 4, 'Hello.')], NOW);
    expect(tape).toMatchObject({ ids: 0, comments: 1, found: null, idPeople: [] });
  });

  it('reads the time whether the database gives a date or the cache gives its text', () => {
    const [tape] = tapeNews([{ tape_id: FESTER, author_name: 'simfonik', content: 'Hello.', created_at: new Date(NOW - HOUR) }], NOW);
    expect(tape.at).toBe(ago(1));
  });
});

const news = (n: number, hours: number, kind: 'ids' | 'talk' | 'both'): TapeNews => ({
  tape_id: `tape-${n}`,
  title: `Tape ${n}`,
  djs: 'DJ',
  cover: '',
  at: ago(hours),
  ids: kind === 'talk' ? 0 : 5,
  comments: kind === 'ids' ? 0 : 1,
  idPeople: kind === 'talk' ? [] : ['simfonik'],
  commentPeople: kind === 'ids' ? [] : ['Dazzler'],
  found: kind === 'talk' ? null : ago(hours),
  talked: kind === 'ids' ? null : ago(hours),
});
const shown = (tapes: TapeNews[]) => heldRows(tapes).map((tape) => tape.tape_id);

describe('the tapes the home page has room for', () => {
  it('shows them all while there are six or fewer', () => {
    expect(shown([news(1, 1, 'ids'), news(2, 2, 'talk'), news(3, 3, 'both')])).toEqual(['tape-1', 'tape-2', 'tape-3']);
  });

  it('keeps a row for each of the three newest commented tapes, however many tapes have had IDs since', () => {
    const tapes = [...[1, 2, 3, 4, 5, 6, 7].map((n) => news(n, n, 'ids')), news(8, 50, 'talk'), news(9, 60, 'talk'), news(10, 70, 'talk'), news(11, 80, 'talk')];
    // The three newest of each, newest first; the fourth comment is one too many.
    expect(shown(tapes)).toEqual(['tape-1', 'tape-2', 'tape-3', 'tape-8', 'tape-9', 'tape-10']);
  });

  it('keeps a row for each of the three newest tapes with IDs, however many have been commented on since', () => {
    const tapes = [...[1, 2, 3, 4, 5, 6, 7].map((n) => news(n, n, 'talk')), news(8, 50, 'ids'), news(9, 60, 'ids'), news(10, 70, 'ids'), news(11, 80, 'ids')];
    expect(shown(tapes)).toEqual(['tape-1', 'tape-2', 'tape-3', 'tape-8', 'tape-9', 'tape-10']);
  });

  it('gives the rows nobody is holding to whatever is newest', () => {
    // Three tapes have both, so they hold all six places between them and three are left over.
    const tapes = [news(1, 1, 'both'), news(2, 2, 'both'), news(3, 3, 'both'), news(4, 4, 'ids'), news(5, 5, 'talk'), news(6, 6, 'ids'), news(7, 7, 'talk')];
    expect(shown(tapes)).toEqual(['tape-1', 'tape-2', 'tape-3', 'tape-4', 'tape-5', 'tape-6']);
  });
});

describe('the tapes a phone has room for', () => {
  const phone = (tapes: TapeNews[]) => heldRows(tapes, PHONE_ROWS).map((tape) => tape.tape_id);

  it('are four, with a row kept for each of the two newest commented tapes and the two with the newest IDs', () => {
    const ids = [1, 2, 3, 4, 5, 6, 7].map((n) => news(n, n, 'ids'));
    expect(phone([...ids, news(8, 50, 'talk'), news(9, 60, 'talk'), news(10, 70, 'talk')])).toEqual(['tape-1', 'tape-2', 'tape-8', 'tape-9']);
    const talk = [1, 2, 3, 4, 5, 6, 7].map((n) => news(n, n, 'talk'));
    expect(phone([...talk, news(8, 50, 'ids'), news(9, 60, 'ids'), news(10, 70, 'ids')])).toEqual(['tape-1', 'tape-2', 'tape-8', 'tape-9']);
  });

  it('are always among the six, whatever the mix of comments and IDs', () => {
    const kinds = ['ids', 'talk', 'both'] as const;
    // Every arrangement of the three kinds over nine tapes, newest first: 19,683 home pages.
    for (let mix = 0; mix < 3 ** 9; mix++) {
      const tapes = Array.from({ length: 9 }, (_, n) => news(n + 1, n + 1, kinds[Math.floor(mix / 3 ** n) % 3]));
      const six = new Set(shown(tapes));
      const four = phone(tapes);
      expect(four).toHaveLength(4);
      expect(four.filter((id) => !six.has(id))).toEqual([]);
    }
  });
});

describe('whose the news is', () => {
  const tape = (over: Partial<TapeNews>): TapeNews => ({ ...news(1, 1, 'both'), ...over });

  it('credits the IDs and the comments apart when they are different people’s', () => {
    expect(credits(tape({ ids: 46, comments: 1, idPeople: ['simfonik'], commentPeople: ['Dazzler'] }))).toEqual([
      { what: '46 IDs', people: ['simfonik'], more: 0 },
      { what: '1 comment', people: ['Dazzler'], more: 0 },
    ]);
  });

  it('says it in one line when the same people did both', () => {
    expect(credits(tape({ ids: 42, comments: 2, idPeople: ['Josh McClintock', 'simfonik'], commentPeople: ['simfonik', 'Josh McClintock'] }))).toEqual([
      { what: '42 IDs · 2 comments', people: ['Josh McClintock', 'simfonik'], more: 0 },
    ]);
  });

  it('names two people and counts the rest', () => {
    expect(credits(tape({ ids: 1, comments: 0, idPeople: ['a', 'b', 'c', 'd'], commentPeople: [] }))).toEqual([{ what: '1 ID', people: ['a', 'b'], more: 2 }]);
  });

  it('has a line only for what there is', () => {
    expect(credits(tape({ ids: 0, comments: 3, idPeople: [], commentPeople: ['Dazzler'] }))).toEqual([{ what: '3 comments', people: ['Dazzler'], more: 0 }]);
  });
});

describe('where a row goes', () => {
  it('is the tracklist when the newest thing on the tape is IDs, and the top of the page when it is a comment', () => {
    const tape = news(1, 1, 'both');
    expect(newestIsIds({ ...tape, found: ago(1), talked: ago(2) })).toBe(true);
    expect(newestIsIds({ ...tape, found: ago(2), talked: ago(1) })).toBe(false);
    expect(newestIsIds({ ...tape, found: ago(1), talked: null })).toBe(true);
    expect(newestIsIds({ ...tape, found: null, talked: ago(1) })).toBe(false);
  });
});

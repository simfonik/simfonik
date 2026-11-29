// What is lately new on the tapes, for the home page: comments and posts of track IDs, told tape by tape
// (SIM-70). A tape that has had both, or several sittings of IDs, is told once.
import { getCoverImageWithFallback, getTapeById } from './data';
import { readComposed } from './track-ids/compose';

/** How long a comment or a post of IDs is news. The home page tells of nothing older. */
export const NEWS_DAYS = 9;
/** Rows on the home page, and on a phone, where six would fill the first screen and hide the tapes below (SIM-72). */
export const ROWS = 6;
export const PHONE_ROWS = 4;
/** Names given in a line of credit; anyone further is counted. */
const NAMED = 2;

const DAY = 86_400_000;

/** A comment as the database gives it. */
export type Posted = { tape_id: string; author_name: string; content: string; created_at: string | Date };

export type TapeNews = {
  tape_id: string;
  title: string;
  /** The first two DJs' names, and a mark that there are more. */
  djs: string;
  cover: string;
  /** When the newest of it was posted. */
  at: string;
  /** How many IDs were added, and how many comments made. */
  ids: number;
  comments: number;
  /** Who added the IDs, whoever added most first; and who commented, the latest first. */
  idPeople: string[];
  commentPeople: string[];
  /** When the newest IDs and the newest comment were posted, where there are any. */
  found: string | null;
  talked: string | null;
};

const counted = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * The IDs of a post that stand, given the places its writer has spoken of in newer posts (`seen`, which
 * this adds to). The newest word on a place is the one that counts: an ID posted again there is a
 * correction and not another ID, and a place cleared afterwards holds none.
 */
export function standing<T extends { side: number; start: number; gone: boolean }>(seen: Set<string>, ids: T[]): T[] {
  const stand: T[] = [];
  for (const id of ids) {
    const place = `${id.side}:${id.start}`;
    if (seen.has(place)) continue;
    seen.add(place);
    if (!id.gone) stand.push(id);
  }
  return stand;
}

/**
 * The tapes that have news, the newest first, from the comments posted on them. A post of IDs counts for
 * the IDs of it that stand; one that only takes marks away, or only says again what a newer post has
 * said, is no news. `now` is the time, in milliseconds.
 */
export function tapeNews(posts: Posted[], now: number): TapeNews[] {
  const tapes = new Map<string, TapeNews>();
  const added = new Map<string, Map<string, number>>();
  // The places each person has spoken of on each tape, in the posts read so far.
  const spoken = new Map<string, Set<string>>();
  const dated = posts.map((post) => ({ ...post, at: new Date(post.created_at) })).sort((a, b) => b.at.getTime() - a.at.getTime());
  for (const post of dated) {
    if (now - post.at.getTime() > NEWS_DAYS * DAY) continue;
    const tape = getTapeById(post.tape_id);
    if (!tape) continue;
    const ids = readComposed(
      post.content,
      tape.sides.map((side) => side.position),
    );
    const whose = `${tape.id}\n${post.author_name}`;
    if (ids && !spoken.has(whose)) spoken.set(whose, new Set());
    const count = ids ? standing(spoken.get(whose)!, ids).length : 0;
    if (ids && count === 0) continue;

    const at = post.at.toISOString();
    let news = tapes.get(tape.id);
    if (!news) {
      news = {
        tape_id: tape.id,
        title: tape.title,
        djs: tape.djs.length > 2 ? `${tape.djs[0].name}, ${tape.djs[1].name}, …` : tape.djs.map((dj) => dj.name).join(', '),
        cover: getCoverImageWithFallback(tape),
        at,
        ids: 0,
        comments: 0,
        idPeople: [],
        commentPeople: [],
        found: null,
        talked: null,
      };
      tapes.set(tape.id, news);
      added.set(tape.id, new Map());
    }
    if (ids) {
      news.ids += count;
      news.found ??= at;
      const by = added.get(tape.id)!;
      by.set(post.author_name, (by.get(post.author_name) ?? 0) + count);
    } else {
      news.comments += 1;
      news.talked ??= at;
      if (!news.commentPeople.includes(post.author_name)) news.commentPeople.push(post.author_name);
    }
  }
  // Where two people added as many, the one who added last comes first: the sort keeps the order they were met in.
  for (const news of tapes.values()) news.idPeople = [...added.get(news.tape_id)!].sort((a, b) => b[1] - a[1]).map(([name]) => name);
  return [...tapes.values()];
}

/**
 * The tapes there is room for in so many `rows`, the newest first. Half the rows are sure to go to the
 * tapes most lately commented on and half to those with the newest IDs (three and three of six, two and
 * two of a phone's four), so that a run of one never pushes the other off the page; the rows left over go
 * to whatever is newest. The tapes of fewer rows are always among the tapes of more.
 */
export function heldRows(tapes: TapeNews[], rows = ROWS): TapeNews[] {
  const newest = (key: 'talked' | 'found') =>
    tapes
      .filter((tape) => tape[key])
      .sort((a, b) => b[key]!.localeCompare(a[key]!))
      .slice(0, rows / 2);
  const kept = new Set([...newest('talked'), ...newest('found')]);
  for (const tape of tapes) {
    if (kept.size >= rows) break;
    kept.add(tape);
  }
  return tapes.filter((tape) => kept.has(tape));
}

/**
 * What is new on a tape and whose it is: "46 IDs" by one person and "1 comment" by another are two lines of
 * credit; where the same people did both, they are one. A line names two people and counts the `more`.
 */
export function credits(tape: TapeNews): { what: string; people: string[]; more: number }[] {
  const line = (what: string, people: string[]) => ({ what, people: people.slice(0, NAMED), more: Math.max(0, people.length - NAMED) });
  const ids = tape.ids > 0 ? counted(tape.ids, 'ID', 'IDs') : '';
  const talk = tape.comments > 0 ? counted(tape.comments, 'comment', 'comments') : '';
  const same = tape.idPeople.length === tape.commentPeople.length && tape.idPeople.every((name) => tape.commentPeople.includes(name));
  if (ids && talk && same) return [line(`${ids} · ${talk}`, tape.idPeople)];
  return [...(ids ? [line(ids, tape.idPeople)] : []), ...(talk ? [line(talk, tape.commentPeople)] : [])];
}

/** Whether the newest thing on the tape is IDs: a row then goes to the tape's tracklist, and to its comments if not. */
export const newestIsIds = (tape: TapeNews) => tape.found !== null && (tape.talked === null || tape.found > tape.talked);

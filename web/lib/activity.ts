// The Recent Activity page (SIM-71): everything said and every track found, in order of time, gathered
// tape by tape. The home page's six rows (lib/recent-activity.ts) lead here.
import { getCoverImageWithFallback, getTapeById } from './data';
import { lineBreaks } from './line-breaks';
import { standing } from './recent-activity';
import { clock, readComposed } from './track-ids/compose';

/** A comment as the database gives it. */
export type Post = { id: number; tape_id: string; author_name: string; content: string; created_at: string | Date };

/** The whole page, the comments alone, or the track IDs alone. */
export type View = 'all' | 'comments' | 'ids';

/**
 * One thing that happened: a comment, or one person's sitting of IDs on one tape. `posts` are the comments
 * it was read from, the newest first; `count` is how many IDs stand from the sitting, and null for a comment.
 */
export type Entry = { posts: number[]; tape_id: string; author: string; at: string; count: number | null };

/** What happened on one tape with no more than a day between one thing and the next, the newest first. */
export type Thread = { tape_id: string; entries: Entry[] };

/** A track someone found: where on the tape it starts, as an ID writes it, and its name. */
export type Found = { at: string; name: string };

/** An entry with what there is to read in it: what was said, or the first of the tracks found. */
export type Told = { key: number; author: string; at: string; href: string } & ({ text: string } | { count: number; tracks: Found[] });

export type ThreadShown = { tape_id: string; heading: string; year: string; cover: string; told: Told[] };

/** Posts by one person on one tape are one sitting while no more than this lies between one and the next. */
const SITTING_GAP = 12 * 60 * 60 * 1000;
/** A tape is told once while no more than this lies between one thing on it and the next. */
const THREAD_GAP = 24 * 60 * 60 * 1000;
/** Threads to a page. */
export const PER_PAGE = 20;
/** Tracks named under a sitting; the rest are counted. */
export const TRACKS_SHOWN = 3;

const sides = (tapeId: string) => getTapeById(tapeId)?.sides.map((side) => side.position);

/**
 * Everything that has happened, the newest first: each comment, and each sitting of IDs as one entry. A
 * sitting with no ID left standing, and anything on a tape the archive doesn't have, is left out.
 */
export function entries(posts: Post[]): Entry[] {
  const out: (Entry & { seen?: Set<string> })[] = [];
  const sittings = new Map<string, { entry: Entry; seen: Set<string>; earliest: number }>();
  const dated = posts.map((post) => ({ ...post, at: new Date(post.created_at) })).sort((a, b) => b.at.getTime() - a.at.getTime());
  for (const post of dated) {
    const positions = sides(post.tape_id);
    if (!positions) continue;
    const entry = { posts: [post.id], tape_id: post.tape_id, author: post.author_name, at: post.at.toISOString() };
    const ids = readComposed(post.content, positions);
    if (!ids) {
      out.push({ ...entry, count: null });
      continue;
    }
    const who = `${post.author_name}\n${post.tape_id}`;
    let sitting = sittings.get(who);
    if (sitting && sitting.earliest - post.at.getTime() <= SITTING_GAP) sitting.entry.posts.push(post.id);
    else {
      sitting = { entry: { ...entry, count: 0 }, seen: new Set(), earliest: 0 };
      sittings.set(who, sitting);
      out.push(sitting.entry);
    }
    sitting.earliest = post.at.getTime();
    sitting.entry.count! += standing(sitting.seen, ids).length;
  }
  return out.filter((entry) => entry.count !== 0);
}

export const viewed = (all: Entry[], view: View) => (view === 'all' ? all : all.filter((entry) => (entry.count === null) === (view === 'comments')));

/** The entries gathered tape by tape, in the order of each gathering's newest. */
export function threads(all: Entry[]): Thread[] {
  const out: Thread[] = [];
  const open = new Map<string, { thread: Thread; earliest: number }>();
  for (const entry of all) {
    const at = new Date(entry.at).getTime();
    const going = open.get(entry.tape_id);
    if (going && going.earliest - at <= THREAD_GAP) {
      going.thread.entries.push(entry);
      going.earliest = at;
    } else {
      const thread = { tape_id: entry.tape_id, entries: [entry] };
      open.set(entry.tape_id, { thread, earliest: at });
      out.push(thread);
    }
  }
  return out;
}

/** One page of the rows, and which page it is of how many: a page asked for that isn't there is the nearest that is. */
export function paged<T>(rows: T[], asked: number, per = PER_PAGE): { rows: T[]; page: number; total: number } {
  const total = Math.max(1, Math.ceil(rows.length / per));
  const page = Math.min(Math.max(1, Number.isFinite(asked) ? Math.floor(asked) : 1), total);
  return { rows: rows.slice((page - 1) * per, page * per), page, total };
}

/**
 * The tracks a sitting named, in the tape's order, from what its posts say (`contents`, the newest first).
 * An ID with no name to read, a "?" for its artist or its title, is counted in the sitting and not listed.
 */
export function tracksFound(contents: string[], tapeId: string): Found[] {
  const positions = sides(tapeId) ?? [];
  const seen = new Set<string>();
  return contents
    .flatMap((content) => standing(seen, readComposed(content, positions) ?? []))
    .filter((id) => /[\p{L}\p{N}]/u.test(id.artist) && /[\p{L}\p{N}]/u.test(id.title))
    .sort((a, b) => a.side - b.side || a.start - b.start)
    .map((id) => ({ at: `${positions.length > 1 ? `${positions[id.side]} ` : ''}${clock(id.start)}`, name: `${id.artist} — ${id.title}` }));
}

/** A thread as the page shows it, given what its posts say (`contents`, by the post's number). */
export function shown(thread: Thread, contents: Map<number, string>): ThreadShown | null {
  const tape = getTapeById(thread.tape_id);
  if (!tape) return null;
  return {
    tape_id: tape.id,
    heading: `${tape.djs.map((dj) => dj.name).join(', ')} — ${tape.title}`,
    year: tape.released,
    cover: getCoverImageWithFallback(tape),
    told: thread.entries.map((entry) => {
      const said = entry.posts.map((id) => contents.get(id) ?? '');
      const base = { key: entry.posts[0], author: entry.author, at: entry.at };
      return entry.count === null
        ? { ...base, href: `/tapes/${tape.id}#comments`, text: lineBreaks(said[0]).trim() }
        : { ...base, href: `/tapes/${tape.id}#tracklist`, count: entry.count, tracks: tracksFound(said, tape.id).slice(0, TRACKS_SHOWN) };
    }),
  };
}

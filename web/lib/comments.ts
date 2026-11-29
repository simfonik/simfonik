import { unstable_cache } from 'next/cache';
import { entries, paged, shown, threads, viewed, type Post, type ThreadShown, type View } from './activity';
import { sql } from './db';
import { getTapeById } from './data';
import { NEWS_DAYS, tapeNews, type TapeNews } from './recent-activity';
import { ID_POST, readComposed } from './track-ids/compose';

export const COMMENTS_CACHE_TAG = 'comments';

// Comments are rare, so cached reads only refresh when a comment is written
// (the submit and admin routes expire the tag, lib/cache.ts) or once a day. Keeping the
// database idle between writes is what lets Neon scale to zero.
const cacheOptions = { tags: [COMMENTS_CACHE_TAG], revalidate: 60 * 60 * 24 };

export type TapeComment = {
  id: number;
  tape_id: string;
  author_name: string;
  content: string;
  created_at: string;
};

export const getTapeComments = unstable_cache(
  async (tapeId: string): Promise<TapeComment[]> => {
    const { rows } = await sql`
      SELECT id, tape_id, author_name, content, created_at
      FROM comments
      WHERE tape_id = ${tapeId} AND approved = true
      ORDER BY created_at ASC
    `;
    return rows as TapeComment[];
  },
  ['comments-by-tape'],
  cacheOptions
);

// Posts of track IDs are comments too, and the admin's list tells them from the talk: the database finds
// the comments that may be posts of IDs (`ID_POST`), and each is then put to the reader's own test on its
// own tape, so that a comment which only looks like one (a time and a name on a tape with sides, and no
// side said) is never taken for one.
/** The ids of the comments that are posts of track IDs, approved or not. */
export async function findIdPostIds(): Promise<number[]> {
  const { rows } = await sql`SELECT id, tape_id, content FROM comments WHERE content ~* ${ID_POST}`;
  return (rows as Pick<TapeComment, 'id' | 'tape_id' | 'content'>[])
    .filter((comment) => {
      const tape = getTapeById(comment.tape_id);
      return tape && readComposed(comment.content, tape.sides.map((side) => side.position)) !== null;
    })
    .map((comment) => comment.id);
}

// Everything posted in the days the home page counts as news, talk and posts of track IDs alike. A busy
// nine days is a few hundred posts; the limit is only there so that a flood can't make the read a big one.
const NEWS_READ = 2000;
const fetchNews = unstable_cache(
  async () => {
    const { rows } = await sql`
      SELECT id, tape_id, author_name, content, created_at
      FROM comments
      WHERE approved = true AND created_at > now() - make_interval(days => ${NEWS_DAYS}::int)
      ORDER BY created_at DESC
      LIMIT ${NEWS_READ}
    `;
    return rows as TapeComment[];
  },
  ['recent-news'],
  cacheOptions
);

// The Recent Activity page (lib/activity.ts). Every approved comment is read once and what is kept is small:
// who, on which tape, when, and which comments each thing was read from. What the comments on one page say
// is read when that page is asked for.
const fetchActivityIndex = unstable_cache(
  async () => {
    const { rows } = await sql`SELECT id, tape_id, author_name, content, created_at FROM comments WHERE approved = true ORDER BY created_at DESC`;
    return entries(rows as Post[]);
  },
  ['activity-index'],
  cacheOptions
);

const fetchContents = unstable_cache(
  async (ids: number[]) => {
    const { rows } = await sql`SELECT id, content FROM comments WHERE approved = true AND id = ANY(${ids}::int[])`;
    return rows as Pick<TapeComment, 'id' | 'content'>[];
  },
  ['activity-contents'],
  cacheOptions
);

/** What is lately new on the tapes, for the home page (lib/recent-activity.ts). Nothing, if the database can't be read. */
export async function getRecentNews(): Promise<TapeNews[]> {
  try {
    return tapeNews(await fetchNews(), Date.now());
  } catch (error) {
    console.error('Error fetching recent activity:', error);
    return [];
  }
}

/** One page of the Recent Activity page: its threads, and which page it is of how many. An empty page marked `failed`, if the database can't be read. */
export async function getActivity(view: View, asked: number): Promise<{ threads: ThreadShown[]; page: number; total: number; failed?: true }> {
  try {
    const { rows, page, total } = paged(threads(viewed(await fetchActivityIndex(), view)), asked);
    const ids = rows.flatMap((thread) => thread.entries.flatMap((entry) => entry.posts));
    const contents = new Map((ids.length ? await fetchContents(ids) : []).map((post) => [post.id, post.content]));
    return { threads: rows.map((thread) => shown(thread, contents)).filter((thread) => thread !== null), page, total };
  } catch (error) {
    console.error('Error fetching activity:', error);
    return { threads: [], page: 1, total: 1, failed: true };
  }
}

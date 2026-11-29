import { unstable_cache } from 'next/cache';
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

export type PaginatedComment = {
  id: number;
  tape_id: string;
  author_name: string;
  content: string;
  created_at: string;
  tape_title: string;
  dj_names: string;
  tape_year: string;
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

// The comments page lists what people have said. Posts of track IDs are on each tape's page, in its tracklist
// and that tracklist's history, and are left out of it: exactly those the reader takes for IDs. The database
// finds the comments that may be (`ID_POST`), and each is then put to the reader's own test on its own tape,
// so that a comment which only looks like one (a time and a name on a tape with sides, and no side said) is
// never left out of the talk.
/** The ids of the comments that are posts of track IDs: the approved ones, or with `all` every one (for the admin). */
export async function findIdPostIds(all = false): Promise<number[]> {
  const { rows } = all
    ? await sql`SELECT id, tape_id, content FROM comments WHERE content ~* ${ID_POST}`
    : await sql`SELECT id, tape_id, content FROM comments WHERE approved = true AND content ~* ${ID_POST}`;
  return (rows as Pick<TapeComment, 'id' | 'tape_id' | 'content'>[])
    .filter((comment) => {
      const tape = getTapeById(comment.tape_id);
      return tape && readComposed(comment.content, tape.sides.map((side) => side.position)) !== null;
    })
    .map((comment) => comment.id);
}

const fetchIdPostIds = unstable_cache(() => findIdPostIds(), ['id-post-ids'], cacheOptions);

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

const fetchApprovedCount = unstable_cache(
  async (idPosts: number[]) => {
    const { rows } = await sql`
      SELECT COUNT(*) as count
      FROM comments
      WHERE approved = true AND NOT (id = ANY(${idPosts}::int[]))
    `;
    return parseInt(rows[0].count);
  },
  ['approved-comment-count'],
  cacheOptions
);

const fetchPaginatedRows = unstable_cache(
  async (page: number, perPage: number, idPosts: number[]) => {
    const offset = (page - 1) * perPage;
    const { rows } = await sql`
      SELECT id, tape_id, author_name, content, created_at
      FROM comments
      WHERE approved = true AND NOT (id = ANY(${idPosts}::int[]))
      ORDER BY created_at DESC
      LIMIT ${perPage}
      OFFSET ${offset}
    `;
    return rows as TapeComment[];
  },
  ['paginated-comments'],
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

export async function getPaginatedComments(page = 1, perPage = 30) {
  try {
    const idPosts = await fetchIdPostIds();
    const total = await fetchApprovedCount(idPosts);
    const totalPages = Math.ceil(total / perPage);

    // Pages past the end are a cache key per request; answer them from the
    // (single, cached) count instead of running a query for each.
    const rows = page > totalPages ? [] : await fetchPaginatedRows(page, perPage, idPosts);

    // Enrich with tape data
    const enrichedComments = rows.map((comment) => {
      const tape = getTapeById(comment.tape_id);
      
      if (!tape) {
        return null;
      }

      const djNames = tape.djs.map(dj => dj.name).join(', ');

      return {
        id: comment.id,
        tape_id: comment.tape_id,
        author_name: comment.author_name,
        content: comment.content,
        created_at: comment.created_at,
        tape_title: tape.title,
        dj_names: djNames,
        tape_year: tape.released,
      };
    }).filter((comment): comment is PaginatedComment => comment !== null);

    return {
      comments: enrichedComments,
      total,
      totalPages,
      currentPage: page,
    };
  } catch (error) {
    console.error('Error fetching paginated comments:', error);
    return {
      comments: [],
      total: 0,
      totalPages: 0,
      currentPage: page,
    };
  }
}

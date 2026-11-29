import Link from 'next/link';
import { getRecentNews } from '../lib/comments';
import imageLoader from '../lib/imageLoader';
import { PHONE_ROWS, credits, heldRows, newestIsIds } from '../lib/recent-activity';
import { formatTimeAgo } from '../lib/time-utils';

const label = 'font-mono text-[10px] uppercase tracking-[0.22em] text-[var(--muted)]';
const small = 'font-mono text-[10px] uppercase tracking-[0.18em] text-[var(--muted)] tabular-nums';

// A name this short stays on one line; a longer one breaks where it must, as any words do.
const WHOLE = 22;
const whole = (name: string) => (name.length <= WHOLE ? name.replace(/ /g, ' ') : name);

/**
 * What has lately happened on the tapes, a row to a tape (SIM-70): its cover, its title in the heavy type
 * and whose tape it is, then what is new on it and whose that is, "46 IDs by …" and "1 comment by …", each
 * with its own credit. Nothing here is cut short to fit: a long title, the DJs' names and the credits go to
 * another line instead, the credits to two at the most. Which tapes have a row is lib/recent-activity.ts's
 * business: six of them, and four on a phone. From `lg` up the rows are two columns, each read downwards. "All activity" goes to the Recent
 * Activity page (SIM-71), which tells everything, comments and IDs, in order of time.
 */
export async function RecentActivity() {
  const news = await getRecentNews();
  const tapes = heldRows(news);
  if (tapes.length === 0) return null;
  // A phone has room for four of the six: the rest are left out below `sm`.
  const onPhone = new Set(heldRows(news, PHONE_ROWS).map((tape) => tape.tape_id));

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 pt-8 pb-2">
      <section aria-labelledby="recent-activity-heading">
        <div className="flex items-baseline justify-between mb-4">
          <h2 id="recent-activity-heading" className={label}>
            Recent Activity
          </h2>
          <Link
            href="/activity"
            className="relative font-mono text-[10px] uppercase tracking-[0.22em] text-[var(--accent)] underline-offset-4 hover:underline before:absolute before:-inset-x-2 before:-inset-y-[15px] before:content-['']"
          >
            All activity →
          </Link>
        </div>
        <ul className="grid gap-x-12 lg:grid-flow-col lg:grid-cols-2" style={{ gridTemplateRows: `repeat(${Math.ceil(tapes.length / 2)}, auto)` }}>
          {tapes.map((tape) => (
            <li key={tape.tape_id} className={`min-w-0${onPhone.has(tape.tape_id) ? '' : ' max-sm:hidden'}`}>
              <Link
                href={`/tapes/${tape.tape_id}${newestIsIds(tape) ? '#tracklist' : '#comments'}`}
                className="flex items-start gap-3 py-2.5 sm:items-center hover:bg-[var(--bg-hover)] -mx-2 px-2 transition-colors"
              >
                <span className="mt-0.5 block h-10 w-[60px] shrink-0 sm:mt-0 sm:h-12 sm:w-[72px]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={imageLoader({ src: tape.cover, width: 400 })}
                    alt=""
                    width={72}
                    height={48}
                    loading="lazy"
                    decoding="async"
                    className={`h-full w-full object-contain${tape.cover.includes('/generated/placeholders/') ? ' scale-90' : ''}`}
                  />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-3">
                    <span className="min-w-0 flex-1 break-words">
                      {/* leading-tight: at the height of its own size the heavy type's descenders are cut off. */}
                      {/* The space is for a screen reader and a copy of the row; with the margin it makes the gap the eye sees. */}
                      <span className="mr-2 font-display text-base leading-tight text-[var(--text)]">{tape.title}</span>{' '}
                      {/* The DJs go to a line of their own, whole, rather than break in the middle of a name. */}
                      <span className="inline-block max-w-full text-sm text-[var(--accent)]">{tape.djs}</span>
                    </span>
                    <span className={`${small} shrink-0`}>{formatTimeAgo(tape.at)}</span>
                  </span>
                  <span className={`${small} mt-1 flex flex-wrap gap-x-4 gap-y-1`}>
                    {credits(tape).map(({ what, people, more }) => (
                      <span key={what} className="line-clamp-2 max-w-full break-words">
                        {what} by {people.map(whole).join(', ')}
                        {more > 0 && ` +${more}`}
                      </span>
                    ))}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

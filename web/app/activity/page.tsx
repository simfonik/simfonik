import type { Metadata } from "next";
import Link from "next/link";
import type { Found, ThreadShown, Told, View } from "../../lib/activity";
import { getActivity } from "../../lib/comments";
import imageLoader from "../../lib/imageLoader";
import { formatTimeAgo } from "../../lib/time-utils";

export const metadata: Metadata = {
  title: "Recent Activity - Simfonik",
  description: "Recent comments and track IDs from the Simfonik mixtape archive community",
  robots: {
    index: false,
    follow: true,
  },
};

type Props = {
  searchParams: Promise<{ show?: string; page?: string }>;
};

const label = "font-mono text-[10px] uppercase tracking-[0.22em]";
const VIEWS: [View, string][] = [
  ["all", "All"],
  ["comments", "Comments"],
  ["ids", "Track IDs"],
];

// A link in the small type is a finger's width and height all the same: its edges reach past its words,
// by as much as its own height leaves wanting.
const reach = "relative before:absolute before:-inset-x-2.5 before:content-['']";
const reachView = `${reach} before:-inset-y-1`;
const reachTurn = `${reach} before:-inset-y-[15px]`;
const NOTHING: Record<View, string> = { all: "Nothing here yet", comments: "No comments yet", ids: "No track IDs yet" };

const address = (view: View, page = 1) => {
  const query = [view !== "all" && `show=${view}`, page > 1 && `page=${page}`].filter(Boolean).join("&");
  return `/activity${query ? `?${query}` : ""}`;
};

/** The tracks someone found, as a tracklist: where each starts, then its name. */
function Tracks({ tracks, count }: { tracks: Found[]; count: number }) {
  const more = count - tracks.length;
  return (
    <ol className="space-y-1">
      {/* From `sm` up the times are a column; on a phone each leads its line, and a long name wraps. */}
      {tracks.map((track) => (
        <li key={track.at} className="text-sm leading-snug text-[var(--text)] sm:flex sm:items-baseline sm:gap-3">
          <span className="mr-2 font-mono text-[11px] tabular-nums text-[var(--muted)] sm:mr-0 sm:w-[4.5rem] sm:shrink-0">{track.at}</span>
          <span className="break-words sm:min-w-0">{track.name}</span>
        </li>
      ))}
      {more > 0 && (
        <li className="sm:flex sm:items-baseline sm:gap-3">
          <span className="hidden sm:block sm:w-[4.5rem] sm:shrink-0" />
          <span className={`${label} text-[var(--muted)]`}>+{more} more</span>
        </li>
      )}
    </ol>
  );
}

/** Who did it, what kind of thing it was, and when; then the thing itself: the tracks as a list, or what was said. */
function Entry({ told }: { told: Told }) {
  const isIds = "count" in told;
  return (
    <li>
      <Link href={told.href} className="block py-2.5 -mx-2 px-2 hover:bg-[var(--surface)] active:bg-[var(--surface)] transition-colors">
        {/* Each part stays whole when the line wraps on a phone. */}
        <div className={`${label} mb-2 text-[var(--muted)] [&>span]:whitespace-nowrap`}>
          <span className="text-[var(--text)]">{told.author}</span> ·{" "}
          <span>{isIds ? `${told.count} ${told.count === 1 ? "track ID" : "track IDs"}` : "comment"}</span> · <span>{formatTimeAgo(told.at)}</span>
        </div>
        {isIds ? (
          <Tracks tracks={told.tracks} count={told.count} />
        ) : (
          <p className="line-clamp-3 max-w-[65ch] break-words text-[15px] leading-relaxed text-[var(--text)]">{told.text}</p>
        )}
      </Link>
    </li>
  );
}

/** A tape once, with what happened on it beneath, the newest first. */
function Thread({ thread }: { thread: ThreadShown }) {
  const tape = `/tapes/${thread.tape_id}`;
  return (
    <li className="flex gap-4 py-5">
      {/* The title beside it is the link a keyboard and a screen reader meet. */}
      <Link href={tape} tabIndex={-1} aria-hidden className="relative h-16 w-16 flex-shrink-0 self-start sm:h-20 sm:w-20">
        {/* object-top: a cassette's picture is wider than it is tall, and starts level with the title all the same. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={imageLoader({ src: thread.cover, width: 400 })} alt="" className="absolute inset-0 h-full w-full object-contain object-top" loading="lazy" decoding="async" />
      </Link>
      <div className="min-w-0 flex-1">
        <h2 className="font-display text-xl leading-tight text-balance text-[var(--text)]">
          <Link href={tape} className="hover:text-[var(--accent-text)] active:text-[var(--accent-text)] transition-colors">
            {thread.heading}
            <span className={`${label} ml-2 text-[var(--muted)]`}>{thread.year}</span>
          </Link>
        </h2>
        <ul className="mt-1">
          {thread.told.map((told) => (
            <Entry key={told.key} told={told} />
          ))}
        </ul>
      </div>
    </li>
  );
}

export default async function ActivityPage({ searchParams }: Props) {
  const params = await searchParams;
  const view: View = params.show === "comments" || params.show === "ids" ? params.show : "all";
  const { threads, page, total, failed } = await getActivity(view, parseInt(params.page || "1", 10));
  const turn = `${reachTurn} text-[var(--text)] hover:text-[var(--accent-text)] active:text-[var(--accent-text)] transition-colors`;

  return (
    <div className="min-h-screen">
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-10 sm:py-14">
        <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl leading-[0.95] text-[var(--text)] mb-10">Recent Activity</h1>

        <div className="max-w-3xl">
          {/* Three views of the one list. */}
          <nav aria-label="Show" className="mb-4 flex gap-6">
            {VIEWS.map(([value, name]) => (
              <Link
                key={value}
                href={address(value)}
                aria-current={value === view ? "page" : undefined}
                className={`${label} ${reachView} py-3 transition-colors ${value === view ? "text-[var(--text)] after:absolute after:inset-x-0 after:bottom-1.5 after:h-px after:bg-[var(--text)]" : "text-[var(--muted)] hover:text-[var(--text)] active:text-[var(--text)]"}`}
              >
                {name}
              </Link>
            ))}
          </nav>

          {threads.length === 0 ? (
            <p className={`${label} py-12 text-[var(--muted)]`}>{failed ? "This couldn’t be loaded just now. Try again in a minute." : NOTHING[view]}</p>
          ) : (
            <ul className="divide-y divide-[var(--border)]">
              {threads.map((thread) => (
                <Thread key={thread.told[0].key} thread={thread} />
              ))}
            </ul>
          )}

          {total > 1 && (
            <nav aria-label="Pages" className={`${label} mt-16 border-t-[1.5px] border-[var(--border)] pt-8 flex items-center justify-between`}>
              {page > 1 ? (
                <Link href={address(view, page - 1)} className={turn}>
                  ← Newer
                </Link>
              ) : (
                <span />
              )}
              <span className="text-[var(--muted)]">
                Page {page} of {total}
              </span>
              {page < total ? (
                <Link href={address(view, page + 1)} className={turn}>
                  Older →
                </Link>
              ) : (
                <span />
              )}
            </nav>
          )}
        </div>
      </main>
    </div>
  );
}

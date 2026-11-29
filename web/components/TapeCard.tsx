import Link from 'next/link';
import type { Tape } from '../types/tape';
import { getCoverImageWithFallback } from '../lib/data';
import imageLoader from '../lib/imageLoader';

/** The widths a tape's cover is made in (scripts/optimize-images.mjs). */
const WIDTHS = [400, 800, 1200];

/** Cards to a row at its widest, on the pages that list tapes with this card. */
export const FIRST_ROW = 3;

/**
 * A tape as the DJ and series pages list it: its cover, the year, the title and whose it is, the whole card a
 * link to the tape. The home page's gallery draws its own (TapeGalleryWithSearch): that one is searched and
 * grows in the browser. The cover's addresses are the ones the gallery uses, so a cover seen there is not
 * fetched again here. `eager` is for the cards of the first row, which are on the first screen: their covers
 * load at once, where the rest wait until they are near.
 */
export function TapeCard({ tape, alt, eager = false }: { tape: Tape; alt: string; eager?: boolean }) {
  const cover = getCoverImageWithFallback(tape);
  const src = imageLoader({ src: cover, width: 800 });
  const srcSet = src.startsWith('/optimized/') ? WIDTHS.map((width) => `${imageLoader({ src: cover, width })} ${width}w`).join(', ') : undefined;

  return (
    <article className="group relative cursor-pointer">
      <Link href={`/tapes/${tape.id}`} className="absolute inset-0 z-10" aria-label={`View ${tape.title}`} />
      <div className="relative w-full aspect-[3/2] mb-5 overflow-hidden pointer-events-none">
        {/* A cover rests on the bottom of its box, so every caption is as far under its cover as the next. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          srcSet={srcSet}
          sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
          alt={alt}
          loading={eager ? 'eager' : 'lazy'}
          fetchPriority={eager ? 'high' : undefined}
          className={`absolute inset-0 w-full h-full object-contain object-bottom ${cover.includes('/generated/placeholders/') ? 'origin-bottom scale-90' : ''}`}
        />
      </div>
      <div className="flex items-baseline justify-between gap-3 mb-3 pointer-events-none">
        {tape.released && <span className="font-mono text-[10px] uppercase tracking-[0.25em] text-[var(--muted)]">{tape.released}</span>}
      </div>
      <h2 className="font-display text-2xl sm:text-3xl leading-[1.05] text-[var(--text)] mb-3 group-hover:text-[var(--accent-text)] transition-colors pointer-events-none">
        {tape.title}
      </h2>
      <div className="flex flex-wrap gap-2 relative z-20">
        {tape.djs.map((dj) =>
          dj.link !== false && dj.slug !== 'unknown' ? (
            <Link key={dj.slug} href={`/djs/${dj.slug}`} className="dj-link">
              {dj.name}
            </Link>
          ) : (
            <span key={dj.slug} className="dj-link cursor-default">
              {dj.name}
            </span>
          ),
        )}
      </div>
    </article>
  );
}

import { revalidateTag } from 'next/cache';

/**
 * What is cached under `tag` is done with at once: the next read is a fresh one, and waits for it. A visitor
 * who has just posted a comment, a track ID or a heart reads the page's data again straight away, and has to
 * find what they posted in it, so the old copy is not handed out in the meantime (which is what Next's
 * recommended "max" does).
 */
export function expireTag(tag: string): void {
  revalidateTag(tag, { expire: 0 });
}

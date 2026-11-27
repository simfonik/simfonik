import { getTapeById } from '@/lib/data';
import { sql } from '@/lib/db';
import { addressOf, overLimit } from '@/lib/rate-limit';

// How many plays one address may have counted in an hour. A play is a side started, so a listener makes a
// few; the whole site's busiest hour has had about this many.
const HOURLY_LIMIT = 60;

/** A side of a tape was started (hooks/useAudioPlayer.ts): the play is saved. */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { tapeId, sidePosition } = body;

    // Only a side the tape has is a play, and anything else is refused before the database is asked.
    const tape = typeof tapeId === 'string' ? getTapeById(tapeId) : undefined;
    if (!tape || !tape.sides.some((side) => side.position === sidePosition)) {
      return Response.json({ error: 'Unknown tape or side' }, { status: 400 });
    }

    if (await overLimit(`${addressOf(request)}:plays`, HOURLY_LIMIT)) {
      return Response.json({ error: 'Too many requests. Please try again later.' }, { status: 429 });
    }

    await sql`
      INSERT INTO plays (tape_id, side_position)
      VALUES (${tapeId}, ${sidePosition})
    `;

    return Response.json({ success: true });
  } catch (error) {
    console.error('Error tracking play:', error);
    return Response.json({ error: 'Failed to track play' }, { status: 500 });
  }
}

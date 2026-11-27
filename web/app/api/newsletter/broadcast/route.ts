import { Resend } from 'resend';
import { NextResponse } from 'next/server';
import { adminCheck, LOCKED_MESSAGE } from '@/lib/admin';
import { getTapeById } from '@/lib/data';
import { buildEmailHtml, tapeEmailData, formatTapeSubject, FROM, REPLY_TO } from '@/lib/email';

const resend = new Resend(process.env.RESEND_API_KEY);

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { tapeId, segmentId, message = '', adminPassword } = body;

    const admin = await adminCheck(request, adminPassword);
    if (admin === 'locked') {
      return NextResponse.json({ error: LOCKED_MESSAGE }, { status: 429 });
    }
    if (admin !== 'ok') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (!segmentId || typeof segmentId !== 'string') {
      return NextResponse.json({ error: 'segmentId is required.' }, { status: 400 });
    }

    if (!tapeId || typeof tapeId !== 'string') {
      return NextResponse.json({ error: 'tapeId is required' }, { status: 400 });
    }

    const tape = getTapeById(tapeId);
    if (!tape) {
      return NextResponse.json({ error: `Tape "${tapeId}" not found` }, { status: 404 });
    }

    const { djName, tapeUrl, coverImageUrl, previewText } = tapeEmailData(tape, message);
    const html = buildEmailHtml({ tapeTitle: tape.title, djName, tapeUrl, coverImageUrl, message: message.trim(), previewText });
    const subject = formatTapeSubject(tape);

    const { data, error } = await resend.broadcasts.create({
      name: subject,
      segmentId,
      from: FROM,
      replyTo: REPLY_TO,
      subject,
      previewText,
      html,
      send: true,
    });

    if (error) {
      console.error('Resend broadcast error:', JSON.stringify(error));
      return NextResponse.json({ error: 'Failed to send broadcast. Please try again.' }, { status: 500 });
    }

    return NextResponse.json({ success: true, broadcastId: data?.id });
  } catch (err) {
    console.error('Broadcast error:', err);
    return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 });
  }
}

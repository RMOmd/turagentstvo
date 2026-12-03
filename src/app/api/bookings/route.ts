import { NextRequest, NextResponse } from 'next/server';
import {
  createBookingRecord,
  notifyBookingTelegram,
  validateBookingRequest,
  verifyTurnstileToken,
  type BookingInput,
} from '@/lib/bookings';
import { getClientIp } from '@/lib/client-ip';
import { checkRateLimit } from '@/lib/rate-limit';

export async function POST(req: NextRequest) {
  const clientIp = getClientIp(req);
  const rl = await checkRateLimit(`booking:${clientIp}`, 5, 3_600_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Слишком много заявок. Попробуйте позже.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } }
    );
  }

  const body = (await req.json().catch(() => ({}))) as BookingInput;
  const validated = await validateBookingRequest(body);

  if (!validated.ok) {
    return NextResponse.json({ error: validated.error }, { status: validated.status });
  }

  if (validated.honeypot) {
    return NextResponse.json({ ok: true });
  }

  const captchaOk = await verifyTurnstileToken(body.turnstile_token, clientIp);
  if (!captchaOk) {
    return NextResponse.json(
      { error: 'Не пройдена проверка защиты от ботов. Попробуйте снова.' },
      { status: 400 }
    );
  }

  const bookingId = await createBookingRecord(validated.data);
  await notifyBookingTelegram(bookingId, validated.data);

  return NextResponse.json({
    ok: true,
    booking_id: bookingId,
    total_display: validated.data.totalDisplay,
  });
}

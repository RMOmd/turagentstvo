import { NextRequest, NextResponse } from 'next/server';
import { getGeminiConfig } from '@/lib/ai/gemini-config';
import { runTravelAgent } from '@/lib/ai/gemini-agent';
import { getUserFriendlyErrorMessage, sanitizeSensitiveText } from '@/lib/ai/gemini-errors';
import type { AgentQueryContext } from '@/lib/agent/travel-agent';

const MAX_BODY_BYTES = 64 * 1024;
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 25;
const CHAT_SESSION_COOKIE = 'aeroroute_chat_session';

const rateBuckets = new Map<string, number[]>();

function checkRateLimit(key: string): { allowed: boolean; retryAfterSec?: number } {
  const now = Date.now();
  const windowStart = now - RATE_WINDOW_MS;
  const existing = (rateBuckets.get(key) ?? []).filter((ts) => ts > windowStart);

  if (existing.length >= RATE_MAX_REQUESTS) {
    const oldest = existing[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + RATE_WINDOW_MS - now) / 1000));
    rateBuckets.set(key, existing);
    return { allowed: false, retryAfterSec };
  }

  existing.push(now);
  rateBuckets.set(key, existing);

  if (rateBuckets.size > 2000) {
    for (const [bucketKey, timestamps] of rateBuckets.entries()) {
      if (timestamps.every((ts) => ts <= windowStart)) {
        rateBuckets.delete(bucketKey);
      }
    }
  }

  return { allowed: true };
}

function getClientKey(req: NextRequest, cookieSessionId?: string): string {
  const fwd = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  const realIp = req.headers.get('x-real-ip')?.trim();
  const ip = fwd || realIp || 'local';
  return `${ip}:${cookieSessionId || 'anon'}`;
}

function mapErrorCodeToHttpStatus(code?: string): number {
  if (!code) return 200;
  switch (code) {
    case 'BAD_REQUEST':
    case 'INPUT_TOO_LARGE':
      return 400;
    case 'RATE_LIMITED':
      return 429;
    case 'TIMEOUT':
      return 504;
    case 'MISSING_API_KEY':
    case 'AUTH_ERROR':
    case 'PROVIDER_UNAVAILABLE':
    case 'MODEL_NOT_FOUND':
    case 'NETWORK_ERROR':
      return 503;
    default:
      return 200;
  }
}

export async function POST(req: NextRequest) {
  const config = getGeminiConfig();
  const cookieSessionId = req.cookies.get(CHAT_SESSION_COOKIE)?.value;

  const contentLength = Number(req.headers.get('content-length') || 0);
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return NextResponse.json(
      { error: 'Request payload is too large', error_code: 'INPUT_TOO_LARGE' },
      { status: 413, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  let rawBodyText = '';
  try {
    rawBodyText = await req.text();
  } catch {
    return NextResponse.json(
      { error: 'Failed to read request body', error_code: 'BAD_REQUEST' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  if (Buffer.byteLength(rawBodyText, 'utf8') > MAX_BODY_BYTES) {
    return NextResponse.json(
      { error: 'Request payload exceeds 64 KB limit', error_code: 'INPUT_TOO_LARGE' },
      { status: 413, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  let parsedBody: {
    message?: unknown;
    session_id?: unknown;
    context?: AgentQueryContext;
  };
  try {
    parsedBody = JSON.parse(rawBodyText || '{}') as typeof parsedBody;
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON payload', error_code: 'BAD_REQUEST' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  if (typeof parsedBody.message !== 'string' || !parsedBody.message.trim()) {
    return NextResponse.json(
      { error: 'Empty message', error_code: 'BAD_REQUEST' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const trimmedMessage = parsedBody.message.trim();
  if (trimmedMessage.length > config.maxMessageChars) {
    return NextResponse.json(
      {
        error: `Message exceeds ${config.maxMessageChars} characters`,
        error_code: 'INPUT_TOO_LARGE',
      },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const rate = checkRateLimit(getClientKey(req, cookieSessionId));
  if (!rate.allowed) {
    return NextResponse.json(
      {
        reply: getUserFriendlyErrorMessage(
          {
            code: 'RATE_LIMITED',
            httpStatus: 429,
            retryable: true,
            shouldFallbackModel: false,
            name: 'RateLimit',
            message: 'Too many requests',
          },
          /[а-яА-ЯёЁ]/.test(trimmedMessage) ? 'ru' : 'en'
        ),
        hotels: [],
        applied_filters: {},
        follow_up_questions: [],
        error_code: 'RATE_LIMITED',
      },
      {
        status: 429,
        headers: {
          'Retry-After': String(rate.retryAfterSec ?? 15),
          'Cache-Control': 'no-store',
        },
      }
    );
  }

  const clientCtx =
    parsedBody.context && typeof parsedBody.context === 'object' ? parsedBody.context : undefined;
  const resolvedSessionId =
    typeof parsedBody.session_id === 'string'
      ? parsedBody.session_id
      : typeof clientCtx?.session_id === 'string'
        ? clientCtx.session_id
        : cookieSessionId;

  try {
    const result = await runTravelAgent({
      message: trimmedMessage,
      session_id: resolvedSessionId,
      channel: 'text',
      client_context: clientCtx,
    });

    const httpStatus = mapErrorCodeToHttpStatus(result.error_code);
    const response = NextResponse.json(result, {
      status: httpStatus,
      headers: { 'Cache-Control': 'no-store' },
    });

    if (result.session_id) {
      response.cookies.set(CHAT_SESSION_COOKIE, result.session_id, {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        maxAge: 60 * 60 * 24,
      });
    }

    return response;
  } catch (err) {
    const msg = sanitizeSensitiveText(err instanceof Error ? err.message : 'Unexpected server error');
    console.error('[POST /api/chat] Error:', msg);
    return NextResponse.json(
      {
        error: 'Internal chat error',
        error_code: 'INTERNAL_ERROR',
      },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}

export type GeminiErrorCode =
  | 'MISSING_API_KEY'
  | 'BAD_REQUEST'
  | 'AUTH_ERROR'
  | 'MODEL_NOT_FOUND'
  | 'RATE_LIMITED'
  | 'DAILY_BUDGET_EXCEEDED'
  | 'PROVIDER_UNAVAILABLE'
  | 'TIMEOUT'
  | 'NETWORK_ERROR'
  | 'INVALID_MODEL_RESPONSE'
  | 'TOOL_EXECUTION_ERROR'
  | 'TOOL_VALIDATION_ERROR'
  | 'TOOL_LIMIT_EXCEEDED'
  | 'INPUT_TOO_LARGE'
  | 'DATABASE_ERROR'
  | 'INTERNAL_ERROR';

export class GeminiAgentError extends Error {
  readonly code: GeminiErrorCode;
  readonly httpStatus: number;
  readonly retryable: boolean;
  readonly shouldFallbackModel: boolean;
  readonly retryAfterMs?: number;

  constructor(
    code: GeminiErrorCode,
    message: string,
    opts: {
      httpStatus?: number;
      retryable?: boolean;
      shouldFallbackModel?: boolean;
      retryAfterMs?: number;
    } = {}
  ) {
    super(sanitizeSensitiveText(message));
    this.name = 'GeminiAgentError';
    this.code = code;
    this.httpStatus = opts.httpStatus ?? 500;
    this.retryable = opts.retryable ?? false;
    this.shouldFallbackModel = opts.shouldFallbackModel ?? false;
    this.retryAfterMs = opts.retryAfterMs;
  }
}

export function sanitizeSensitiveText(input: string): string {
  let out = input || '';
  const envKey = typeof process !== 'undefined' ? process.env.GEMINI_API_KEY?.trim() : undefined;
  if (envKey && envKey.length > 6) {
    out = out.split(envKey).join('[REDACTED_KEY]');
  }
  out = out.replace(/AIza[0-9A-Za-z\-_]{15,}/g, '[REDACTED_KEY]');
  out = out.replace(/(x-goog-api-key["']?\s*[:=]\s*["']?)[^"'\s,}]+/gi, '$1[REDACTED]');
  out = out.replace(/([?&]key=)[^&\s]+/gi, '$1[REDACTED]');
  return out;
}

function extractStatus(err: unknown): number | undefined {
  if (!err || typeof err !== 'object') return undefined;
  const rec = err as Record<string, unknown>;
  const direct = rec.status ?? rec.statusCode ?? rec.code;
  if (typeof direct === 'number' && direct >= 100 && direct <= 599) return direct;
  if (typeof rec.message === 'string') {
    const m = rec.message.match(/\b(400|401|403|404|429|500|502|503|504)\b/);
    if (m) return Number(m[1]);
  }
  return undefined;
}

function extractRetryAfterMs(err: unknown): number | undefined {
  if (!err || typeof err !== 'object') return undefined;
  const rec = err as Record<string, unknown>;
  const headers = rec.headers as Record<string, unknown> | undefined;
  const headerVal = headers?.['retry-after'] ?? headers?.['Retry-After'];
  if (typeof headerVal === 'string' || typeof headerVal === 'number') {
    const sec = Number(headerVal);
    if (Number.isFinite(sec) && sec > 0) {
      return Math.min(30000, Math.round(sec * 1000));
    }
  }
  if (typeof rec.message === 'string') {
    const m = rec.message.match(/retry\s*(?:in|after)\s*(\d+(?:\.\d+)?)\s*s/i);
    if (m) {
      return Math.min(30000, Math.round(Number(m[1]) * 1000));
    }
  }
  return undefined;
}

export function classifyGeminiError(err: unknown): GeminiAgentError {
  if (err instanceof GeminiAgentError) return err;

  const rawMsg = err instanceof Error ? err.message : String(err ?? 'Unknown Gemini error');
  const safeMsg = sanitizeSensitiveText(rawMsg);
  const status = extractStatus(err);
  const lower = safeMsg.toLowerCase();

  if (lower.includes('abort') || lower.includes('timeout') || lower.includes('timed out')) {
    return new GeminiAgentError('TIMEOUT', 'Gemini request timed out', {
      httpStatus: 504,
      retryable: true,
      shouldFallbackModel: true,
    });
  }

  if (
    lower.includes('fetch failed') ||
    lower.includes('econnreset') ||
    lower.includes('enotfound') ||
    lower.includes('network')
  ) {
    return new GeminiAgentError('NETWORK_ERROR', 'Network error calling Gemini API', {
      httpStatus: 503,
      retryable: true,
      shouldFallbackModel: false,
    });
  }

  if (status === 400 || lower.includes('invalid_argument')) {
    return new GeminiAgentError('BAD_REQUEST', safeMsg, {
      httpStatus: 400,
      retryable: false,
      shouldFallbackModel: false,
    });
  }

  if (status === 401 || status === 403 || lower.includes('api_key_invalid') || lower.includes('permission_denied')) {
    return new GeminiAgentError('AUTH_ERROR', 'Gemini authentication or permission error', {
      httpStatus: 503,
      retryable: false,
      shouldFallbackModel: false,
    });
  }

  if (status === 404 || lower.includes('not_found') || lower.includes('is not found for api version')) {
    return new GeminiAgentError('MODEL_NOT_FOUND', 'Configured Gemini model is unavailable', {
      httpStatus: 503,
      retryable: false,
      shouldFallbackModel: true,
    });
  }

  if (status === 429 || lower.includes('resource_exhausted') || lower.includes('quota') || lower.includes('rate limit')) {
    return new GeminiAgentError('RATE_LIMITED', 'Gemini free-tier rate limit reached', {
      httpStatus: 429,
      retryable: true,
      shouldFallbackModel: true,
      retryAfterMs: extractRetryAfterMs(err) ?? 2000,
    });
  }

  if (status === 500 || status === 502 || status === 503 || status === 504 || lower.includes('unavailable')) {
    return new GeminiAgentError('PROVIDER_UNAVAILABLE', 'Gemini service temporarily unavailable', {
      httpStatus: 503,
      retryable: true,
      shouldFallbackModel: true,
    });
  }

  return new GeminiAgentError('INTERNAL_ERROR', safeMsg, {
    httpStatus: 500,
    retryable: false,
    shouldFallbackModel: false,
  });
}

export function getUserFriendlyErrorMessage(err: GeminiAgentError, lang: 'ru' | 'ro' | 'en' = 'ru'): string {
  if (err.code === 'MISSING_API_KEY' || err.code === 'AUTH_ERROR') {
    if (lang === 'ro') return 'Serviciul AI nu este configurat momentan. Verificați setările serverului și încercați mai târziu.';
    if (lang === 'en') return 'AI assistant is not configured on the server yet. Please contact the administrator.';
    return 'AI-ассистент сейчас не настроен на сервере (проверьте GEMINI_API_KEY). Попробуйте чуть позже или используйте фильтры каталога.';
  }
  if (err.code === 'DAILY_BUDGET_EXCEEDED') {
    if (lang === 'ro') {
      return 'Limita zilnică a consultantului AI a fost atinsă. Puteți continua căutarea prin filtrele catalogului sau reveniți mâine.';
    }
    if (lang === 'en') {
      return 'The daily AI assistant budget has been reached. You can still browse all tours using the catalog filters or check back tomorrow.';
    }
    return 'Суточный лимит обращений к AI-консультанту исчерпан. Пожалуйста, воспользуйтесь фильтрами каталога или повторите завтра.';
  }
  if (err.code === 'RATE_LIMITED') {
    if (lang === 'ro') return 'Limita temporară de cereri AI a fost atinsă. Încercați peste câteva secunde.';
    if (lang === 'en') return 'AI request quota is temporarily busy. Please try again in a few seconds.';
    return 'Достигнут временный лимит запросов AI. Подождите несколько секунд и повторите запрос.';
  }
  if (err.code === 'TIMEOUT' || err.code === 'PROVIDER_UNAVAILABLE' || err.code === 'NETWORK_ERROR' || err.code === 'MODEL_NOT_FOUND') {
    if (lang === 'ro') return 'Serviciul AI este temporar indisponibil. Filtrele dvs. au fost păstrate — încercați din nou.';
    if (lang === 'en') return 'AI service is temporarily unavailable. Your search context is saved — please retry.';
    return 'Сервис AI временно перегружен или недоступен. Контекст вашего поиска сохранён — попробуйте повторить запрос через пару секунд.';
  }
  if (err.code === 'INPUT_TOO_LARGE' || err.code === 'BAD_REQUEST') {
    if (lang === 'ro') return 'Mesajul este prea lung sau conține date invalide.';
    if (lang === 'en') return 'Message is too long or invalid.';
    return 'Запрос слишком длинный или содержит некорректные параметры.';
  }
  if (lang === 'ro') return 'A apărut o eroare temporară la procesarea cererii. Încercați din nou.';
  if (lang === 'en') return 'Temporary error while processing your request. Please try again.';
  return 'Произошла временная ошибка при обработке запроса. Попробуйте сформулировать запрос чуть иначе или повторите попытку.';
}

export async function sleepWithAbort(ms: number): Promise<void> {
  if (ms <= 0) return;
  await new Promise((resolve) => setTimeout(resolve, ms));
}

export function computeBackoffDelayMs(attempt: number, retryAfterMs?: number): number {
  const base = Math.min(8000, 400 * 2 ** attempt);
  const jitter = Math.floor(Math.random() * 250);
  return retryAfterMs ? Math.max(retryAfterMs, base) : base + jitter;
}

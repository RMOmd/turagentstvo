export interface GeminiConfig {
  apiKey: string | undefined;
  model: string;
  fallbackModel: string;
  backupModels: string[];
  maxOutputTokens: number;
  maxToolCalls: number;
  maxRetries: number;
  timeoutMs: number;
  temperature: number;
  maxHistoryTurns: number;
  maxHistoryChars: number;
  maxMessageChars: number;
  debug: boolean;
}

export const DEFAULT_PRIMARY_MODEL = 'gemini-3.8-flash';
export const DEFAULT_FALLBACK_MODEL = 'gemini-3.1-flash-lite';
export const DEFAULT_FREE_TIER_BACKUPS = [
  'gemini-3.1-flash-lite',
  'gemini-3.5-flash-lite',
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
] as const;

const KNOWN_PAID_OR_PRO_PATTERNS = [/pro\b/i, /ultra/i, /deep-research/i];

function parsePositiveInt(raw: string | undefined, fallback: number, min: number, max: number): number {
  if (!raw) return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(parsed)));
}

function parseTemperature(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(1, Math.max(0, parsed));
}

export function isFreeTierEligibleModel(modelId: string): boolean {
  const clean = modelId.trim().toLowerCase();
  if (!clean) return false;
  if (KNOWN_PAID_OR_PRO_PATTERNS.some((re) => re.test(clean))) return false;
  return clean.includes('flash');
}

export function getGeminiConfig(): GeminiConfig {
  if (typeof window !== 'undefined') {
    throw new Error('getGeminiConfig must never be executed in client-side code');
  }

  const rawKey = process.env.GEMINI_API_KEY?.trim();
  const primary = process.env.GEMINI_MODEL?.trim() || DEFAULT_PRIMARY_MODEL;
  const fallback = process.env.GEMINI_FALLBACK_MODEL?.trim() || DEFAULT_FALLBACK_MODEL;

  const extraBackups = (process.env.GEMINI_BACKUP_MODELS || '')
    .split(',')
    .map((m) => m.trim())
    .filter(Boolean);

  const candidates = Array.from(
    new Set([fallback, ...extraBackups, ...DEFAULT_FREE_TIER_BACKUPS].filter((m) => m !== primary))
  ).filter(isFreeTierEligibleModel);

  const isProd = process.env.NODE_ENV === 'production';

  return {
    apiKey: rawKey && rawKey.length > 0 ? rawKey : undefined,
    model: primary,
    fallbackModel: candidates[0] || DEFAULT_FALLBACK_MODEL,
    backupModels: candidates,
    maxOutputTokens: parsePositiveInt(process.env.GEMINI_MAX_OUTPUT_TOKENS, 4096, 256, 8192),
    maxToolCalls: parsePositiveInt(process.env.GEMINI_MAX_TOOL_CALLS, 8, 1, 16),
    maxRetries: parsePositiveInt(process.env.GEMINI_MAX_RETRIES, 2, 0, 5),
    timeoutMs: parsePositiveInt(process.env.GEMINI_TIMEOUT_MS, 30000, 3000, 60000),
    temperature: parseTemperature(process.env.GEMINI_TEMPERATURE, 0.3),
    maxHistoryTurns: parsePositiveInt(process.env.GEMINI_MAX_HISTORY_TURNS, 12, 2, 30),
    maxHistoryChars: parsePositiveInt(process.env.GEMINI_MAX_HISTORY_CHARS, 12000, 1000, 30000),
    maxMessageChars: parsePositiveInt(process.env.GEMINI_MAX_MESSAGE_CHARS, 1500, 100, 4000),
    debug: !isProd && process.env.GEMINI_DEBUG === 'true',
  };
}

import { FunctionCallingConfigMode, GoogleGenAI } from '@google/genai';
import { getGeminiConfig, type GeminiConfig } from './gemini-config';
import {
  GeminiAgentError,
  classifyGeminiError,
  computeBackoffDelayMs,
  sleepWithAbort,
} from './gemini-errors';
import { GEMINI_TOOL_DECLARATIONS } from './gemini-schemas';
import type { GeminiRawCallResponse, GeminiRunner, GeminiRunnerParams } from './gemini-types';

export class GoogleGeminiRunner implements GeminiRunner {
  private readonly ai: GoogleGenAI;

  constructor(apiKey: string) {
    this.ai = new GoogleGenAI({ apiKey });
  }

  async generateWithTools(params: GeminiRunnerParams): Promise<GeminiRawCallResponse> {
    const response = await this.ai.models.generateContent({
      model: params.model,
      contents: params.contents as never,
      config: {
        systemInstruction: params.systemInstruction,
        temperature: params.temperature,
        maxOutputTokens: params.maxOutputTokens,
        tools: [{ functionDeclarations: GEMINI_TOOL_DECLARATIONS }],
        toolConfig: {
          functionCallingConfig: {
            mode: FunctionCallingConfigMode.AUTO,
          },
        },
        abortSignal: AbortSignal.timeout(params.timeoutMs),
      },
    });

    const firstCandidate = response.candidates?.[0];
    const functionCalls = (response.functionCalls ?? []).map((fc) => ({
      id: fc.id,
      name: fc.name ?? '',
      args: (fc.args && typeof fc.args === 'object' ? fc.args : {}) as Record<string, unknown>,
    })).filter((fc) => Boolean(fc.name));

    const text = functionCalls.length === 0 ? response.text : undefined;

    return {
      text,
      functionCalls,
      modelContent: firstCandidate?.content,
      usageMetadata: response.usageMetadata
        ? {
            promptTokenCount: response.usageMetadata.promptTokenCount,
            candidatesTokenCount: response.usageMetadata.candidatesTokenCount,
            totalTokenCount: response.usageMetadata.totalTokenCount,
          }
        : undefined,
    };
  }
}

export interface ResilientCallResult {
  response: GeminiRawCallResponse;
  modelUsed: string;
  fallbackUsed: boolean;
  attempts: number;
}

const MODEL_COOLDOWN_MS = 5 * 60_000;
const FAST_FAILOVER_TIMEOUT_MS = 8_000;
const modelCooldownUntil = new Map<string, number>();

export function clearModelCooldowns(): void {
  modelCooldownUntil.clear();
}

export async function callGeminiWithResilience(
  runner: GeminiRunner,
  config: GeminiConfig,
  params: Omit<GeminiRunnerParams, 'model' | 'temperature' | 'maxOutputTokens' | 'timeoutMs'>
): Promise<ResilientCallResult> {
  const rawModels = [config.model, ...config.backupModels];
  const now = Date.now();
  const healthyFirst = rawModels.filter((m) => (modelCooldownUntil.get(m) ?? 0) <= now);
  const cooledDown = rawModels.filter((m) => (modelCooldownUntil.get(m) ?? 0) > now);
  const modelsToTry = healthyFirst.length > 0 ? [...healthyFirst, ...cooledDown] : rawModels;

  let attempts = 0;
  let lastError: GeminiAgentError | null = null;

  for (let mIdx = 0; mIdx < modelsToTry.length; mIdx += 1) {
    const modelName = modelsToTry[mIdx];
    const hasBackupRemaining = mIdx < modelsToTry.length - 1;
    const isFallback = modelName !== config.model;
    const attemptTimeoutMs = hasBackupRemaining
      ? Math.min(config.timeoutMs, FAST_FAILOVER_TIMEOUT_MS)
      : config.timeoutMs;

    for (let retry = 0; retry <= config.maxRetries; retry += 1) {
      attempts += 1;
      try {
        const response = await runner.generateWithTools({
          ...params,
          model: modelName,
          temperature: config.temperature,
          maxOutputTokens: config.maxOutputTokens,
          timeoutMs: attemptTimeoutMs,
        });
        modelCooldownUntil.delete(modelName);
        return {
          response,
          modelUsed: modelName,
          fallbackUsed: isFallback,
          attempts,
        };
      } catch (err) {
        const classified = classifyGeminiError(err);
        lastError = classified;

        // Never retry or switch models on invalid arguments or key/permission errors
        if (classified.code === 'BAD_REQUEST' || classified.code === 'AUTH_ERROR') {
          throw classified;
        }

        // Cool down unavailable / high-demand / 404 models so subsequent turns don't wait repeatedly
        if (
          classified.code === 'MODEL_NOT_FOUND' ||
          classified.code === 'PROVIDER_UNAVAILABLE' ||
          classified.code === 'RATE_LIMITED' ||
          classified.code === 'TIMEOUT'
        ) {
          modelCooldownUntil.set(modelName, Date.now() + MODEL_COOLDOWN_MS);
        }

        // If a backup free-tier model is available and this is a model/quota/overload error, fail over immediately
        if (classified.shouldFallbackModel && hasBackupRemaining) {
          break;
        }

        const canRetrySameModel =
          classified.retryable && retry < config.maxRetries && classified.code !== 'MODEL_NOT_FOUND';
        if (canRetrySameModel) {
          const delay = computeBackoffDelayMs(retry, classified.retryAfterMs);
          await sleepWithAbort(delay);
          continue;
        }

        throw classified;
      }
    }
  }

  throw lastError ?? new GeminiAgentError('PROVIDER_UNAVAILABLE', 'All configured Gemini models failed', { httpStatus: 503 });
}

export function createDefaultGeminiRunner(): GoogleGeminiRunner {
  const cfg = getGeminiConfig();
  if (!cfg.apiKey) {
    throw new GeminiAgentError('MISSING_API_KEY', 'GEMINI_API_KEY is not configured', {
      httpStatus: 503,
      retryable: false,
      shouldFallbackModel: false,
    });
  }
  return new GoogleGeminiRunner(cfg.apiKey);
}

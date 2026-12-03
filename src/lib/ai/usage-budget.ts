import { getAppDb } from '@/lib/db';

export interface DailyAiBudgetConfig {
  dailyRequestLimit: number;
  dailyModelCallLimit: number;
}

export interface DailyBudgetCheckResult {
  allowed: boolean;
  reason?: 'request_limit' | 'model_call_limit';
  requests: number;
  modelCalls: number;
}

function parsePositiveInt(val: string | undefined, fallback: number): number {
  const num = Number(val);
  return Number.isFinite(num) && num > 0 ? Math.floor(num) : fallback;
}

export function getDailyAiBudgetConfig(): DailyAiBudgetConfig {
  return {
    dailyRequestLimit: parsePositiveInt(process.env.AI_DAILY_REQUEST_LIMIT, 2000),
    dailyModelCallLimit: parsePositiveInt(process.env.AI_DAILY_MODEL_CALL_LIMIT, 8000),
  };
}

function currentUtcDay(): string {
  return new Date().toISOString().slice(0, 10);
}

export async function consumeDailyAiRequestBudget(): Promise<DailyBudgetCheckResult> {
  const db = await getAppDb();
  const cfg = getDailyAiBudgetConfig();
  const day = currentUtcDay();

  return db.transaction(async (tx) => {
    await tx.run('INSERT INTO ai_usage (day, requests, model_calls) VALUES (?, 0, 0) ON CONFLICT (day) DO NOTHING', [
      day,
    ]);
    const row = await tx.get<{ requests: number; model_calls: number }>(
      'SELECT requests, model_calls FROM ai_usage WHERE day = ?',
      [day]
    );

    const requests = Number(row?.requests ?? 0);
    const modelCalls = Number(row?.model_calls ?? 0);

    if (requests >= cfg.dailyRequestLimit) {
      return { allowed: false, reason: 'request_limit', requests, modelCalls };
    }
    if (modelCalls >= cfg.dailyModelCallLimit) {
      return { allowed: false, reason: 'model_call_limit', requests, modelCalls };
    }

    await tx.run('UPDATE ai_usage SET requests = requests + 1 WHERE day = ?', [day]);
    return { allowed: true, requests: requests + 1, modelCalls };
  });
}

export async function consumeDailyModelCallBudget(): Promise<DailyBudgetCheckResult> {
  const db = await getAppDb();
  const cfg = getDailyAiBudgetConfig();
  const day = currentUtcDay();

  return db.transaction(async (tx) => {
    await tx.run('INSERT INTO ai_usage (day, requests, model_calls) VALUES (?, 0, 0) ON CONFLICT (day) DO NOTHING', [
      day,
    ]);
    const row = await tx.get<{ requests: number; model_calls: number }>(
      'SELECT requests, model_calls FROM ai_usage WHERE day = ?',
      [day]
    );

    const requests = Number(row?.requests ?? 0);
    const modelCalls = Number(row?.model_calls ?? 0);

    if (modelCalls >= cfg.dailyModelCallLimit) {
      return { allowed: false, reason: 'model_call_limit', requests, modelCalls };
    }

    await tx.run('UPDATE ai_usage SET model_calls = model_calls + 1 WHERE day = ?', [day]);
    return { allowed: true, requests, modelCalls: modelCalls + 1 };
  });
}

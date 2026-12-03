import { getDb } from '@/lib/db';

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

export function consumeDailyAiRequestBudget(): DailyBudgetCheckResult {
  const db = getDb();
  const cfg = getDailyAiBudgetConfig();
  const day = currentUtcDay();

  db.exec('BEGIN IMMEDIATE;');
  try {
    db.prepare('INSERT OR IGNORE INTO ai_usage (day, requests, model_calls) VALUES (?, 0, 0)').run(day);
    const row = db
      .prepare('SELECT requests, model_calls FROM ai_usage WHERE day = ?')
      .get(day) as { requests: number; model_calls: number };

    const requests = Number(row?.requests ?? 0);
    const modelCalls = Number(row?.model_calls ?? 0);

    if (requests >= cfg.dailyRequestLimit) {
      db.exec('COMMIT;');
      return { allowed: false, reason: 'request_limit', requests, modelCalls };
    }
    if (modelCalls >= cfg.dailyModelCallLimit) {
      db.exec('COMMIT;');
      return { allowed: false, reason: 'model_call_limit', requests, modelCalls };
    }

    db.prepare('UPDATE ai_usage SET requests = requests + 1 WHERE day = ?').run(day);
    db.exec('COMMIT;');
    return { allowed: true, requests: requests + 1, modelCalls };
  } catch (error) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // ignore
    }
    throw error;
  }
}

export function consumeDailyModelCallBudget(): DailyBudgetCheckResult {
  const db = getDb();
  const cfg = getDailyAiBudgetConfig();
  const day = currentUtcDay();

  db.exec('BEGIN IMMEDIATE;');
  try {
    db.prepare('INSERT OR IGNORE INTO ai_usage (day, requests, model_calls) VALUES (?, 0, 0)').run(day);
    const row = db
      .prepare('SELECT requests, model_calls FROM ai_usage WHERE day = ?')
      .get(day) as { requests: number; model_calls: number };

    const requests = Number(row?.requests ?? 0);
    const modelCalls = Number(row?.model_calls ?? 0);

    if (modelCalls >= cfg.dailyModelCallLimit) {
      db.exec('COMMIT;');
      return { allowed: false, reason: 'model_call_limit', requests, modelCalls };
    }

    db.prepare('UPDATE ai_usage SET model_calls = model_calls + 1 WHERE day = ?').run(day);
    db.exec('COMMIT;');
    return { allowed: true, requests, modelCalls: modelCalls + 1 };
  } catch (error) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // ignore
    }
    throw error;
  }
}

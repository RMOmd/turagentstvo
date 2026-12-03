export interface DbRunResult {
  changes: number;
  lastInsertRowid: number;
}

export interface AppDb {
  readonly dialect: 'postgres' | 'sqlite';
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  get<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T | null>;
  run(sql: string, params?: unknown[]): Promise<DbRunResult>;
  exec(sql: string): Promise<void>;
  transaction<T>(fn: (tx: AppDb) => Promise<T>): Promise<T>;
}

/**
 * Конвертирует SQLite/стандартные позиционные плейсхолдеры `?` в PostgreSQL `$1, $2, ...`,
 * игнорируя символы `?` внутри строковых литералов и SQL-комментариев.
 */
export function convertQuestionPlaceholders(sql: string): string {
  let out = '';
  let idx = 0;
  let i = 0;
  const n = sql.length;

  while (i < n) {
    const ch = sql[i];

    // Однострочный комментарий --
    if (ch === '-' && sql[i + 1] === '-') {
      const end = sql.indexOf('\n', i);
      if (end === -1) {
        out += sql.slice(i);
        break;
      }
      out += sql.slice(i, end + 1);
      i = end + 1;
      continue;
    }

    // Блочный комментарий /* ... */
    if (ch === '/' && sql[i + 1] === '*') {
      const end = sql.indexOf('*/', i + 2);
      if (end === -1) {
        out += sql.slice(i);
        break;
      }
      out += sql.slice(i, end + 2);
      i = end + 2;
      continue;
    }

    // Строковый литерал '...'
    if (ch === "'") {
      let j = i + 1;
      while (j < n) {
        if (sql[j] === "'" && sql[j + 1] === "'") {
          j += 2;
          continue;
        }
        if (sql[j] === "'") {
          j += 1;
          break;
        }
        j += 1;
      }
      out += sql.slice(i, j);
      i = j;
      continue;
    }

    if (ch === '?') {
      idx += 1;
      out += `$${idx}`;
      i += 1;
      continue;
    }

    out += ch;
    i += 1;
  }

  return out;
}

import { getDb } from '@/lib/db';

export type PublicCurrency = 'MDL' | 'USD' | 'EUR';
export type FxCurrency = PublicCurrency | 'RUB';

export interface FxRatesSnapshot {
  rates: Record<FxCurrency, number>;
  updatedAt: string;
}

export const DEFAULT_FX_UPDATED_AT = '2026-12-02';

export const DEFAULT_FX_RATES: Record<FxCurrency, number> = {
  MDL: 0.2,
  USD: 0.011,
  EUR: 0.01,
  RUB: 1,
};

export const CURRENCY_META: Record<PublicCurrency, { symbol: string; prefix?: boolean }> = {
  MDL: { symbol: ' MDL' },
  USD: { symbol: '$', prefix: true },
  EUR: { symbol: '€', prefix: true },
};

/**
 * Единый источник курсов валют из таблицы fx_rates SQLite (с безопасным фоллбеком по умолчанию).
 * Используется и публичным UI (/api/fx + SSR), и AI-агентом / сервером расчёта заявок.
 */
export function getFxRatesSnapshot(): FxRatesSnapshot {
  const rates: Record<FxCurrency, number> = { ...DEFAULT_FX_RATES };
  let updatedAt = DEFAULT_FX_UPDATED_AT;

  try {
    const db = getDb();
    const rows = db
      .prepare('SELECT currency, rate_from_base, updated_at FROM fx_rates')
      .all() as Array<{ currency: string; rate_from_base: number; updated_at: string }>;

    let latestDate = '';
    for (const row of rows) {
      const code = row.currency?.toUpperCase() as FxCurrency;
      const val = Number(row.rate_from_base);
      if ((code === 'MDL' || code === 'USD' || code === 'EUR') && Number.isFinite(val) && val > 0) {
        rates[code] = val;
        if (row.updated_at && row.updated_at > latestDate) {
          latestDate = row.updated_at;
        }
      }
    }
    if (latestDate) updatedAt = latestDate;
  } catch {
    // При недоступности БД возвращаются резервные курсы
  }

  return { rates, updatedAt };
}

export function formatBaseRubPrice(
  rubValue: number,
  currency: PublicCurrency,
  snapshot?: FxRatesSnapshot
): string {
  const fx = snapshot ?? getFxRatesSnapshot();
  const rate = fx.rates[currency] ?? DEFAULT_FX_RATES[currency];
  const val = Math.round(rubValue * rate).toLocaleString('ru-RU');
  const meta = CURRENCY_META[currency];
  return meta.prefix ? `${meta.symbol}${val}` : `${val}${meta.symbol}`;
}

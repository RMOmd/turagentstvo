import { getAppDb } from '@/lib/db';
import {
  CURRENCY_META,
  DEFAULT_FX_RATES,
  DEFAULT_FX_UPDATED_AT,
  type FxCurrency,
  type FxRatesSnapshot,
  type PublicCurrency,
} from './fx-constants';

export {
  CURRENCY_META,
  DEFAULT_FX_RATES,
  DEFAULT_FX_UPDATED_AT,
  type FxCurrency,
  type FxRatesSnapshot,
  type PublicCurrency,
};

/**
 * Единый источник курсов валют из таблицы fx_rates (PostgreSQL / SQLite) с безопасным фоллбеком.
 */
export async function getFxRatesSnapshot(): Promise<FxRatesSnapshot> {
  const rates: Record<FxCurrency, number> = { ...DEFAULT_FX_RATES };
  let updatedAt = DEFAULT_FX_UPDATED_AT;

  try {
    const db = await getAppDb();
    const rows = await db.query<{ currency: string; rate_from_base: number; updated_at: string }>(
      'SELECT currency, rate_from_base, updated_at FROM fx_rates'
    );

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

export async function formatBaseRubPrice(
  rubValue: number,
  currency: PublicCurrency,
  snapshot?: FxRatesSnapshot
): Promise<string> {
  const fx = snapshot ?? (await getFxRatesSnapshot());
  const rate = fx.rates[currency] ?? DEFAULT_FX_RATES[currency];
  const val = Math.round(rubValue * rate).toLocaleString('ru-RU');
  const meta = CURRENCY_META[currency];
  return meta.prefix ? `${meta.symbol}${val}` : `${val}${meta.symbol}`;
}

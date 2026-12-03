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

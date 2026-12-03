import {
  DEFAULT_FX_RATES,
  DEFAULT_FX_UPDATED_AT,
  getFxRatesSnapshot,
  type FxRatesSnapshot,
} from '@/lib/fx';
import type { ChatCurrency, ExtendedCurrency } from './gemini-types';

/**
 * Централизованная конфигурация курсов валют относительно базовой колонки БД (base_price_night_rub).
 * Источник правды: таблица fx_rates через src/lib/fx.ts.
 */
export const FX_CONFIG = {
  source: 'AERO // ROUTE SQLite fx_rates (src/lib/fx.ts)',
  updated_at: DEFAULT_FX_UPDATED_AT,
  rates_from_rub: DEFAULT_FX_RATES as Record<ExtendedCurrency, number>,
};

export type BudgetScope =
  | 'total_trip'
  | 'per_night'
  | 'per_person_total'
  | 'per_person_per_night';

export interface BudgetConversionInput {
  amount: number;
  currency?: string;
  scope?: BudgetScope;
  nights?: number;
  adults?: number;
  children?: number;
  defaultCurrency?: ChatCurrency;
}

export interface BudgetConversionResult {
  ok: boolean;
  ambiguous?: boolean;
  clarification_reason?: 'missing_currency' | 'missing_period' | 'invalid_amount';
  max_price_night_rub?: number;
  currency_used?: ExtendedCurrency;
  scope_used?: BudgetScope;
  effective_nights: number;
  effective_guests: number;
  formatted_label?: string;
  fx_updated_at: string;
}

const CURRENCY_PATTERNS: Array<[ExtendedCurrency, RegExp[]]> = [
  [
    'USD',
    [
      /\$/i,
      /(?:^|[^a-z])(?:us\$|usd|dollars?|bucks?|dolari?)(?=$|[^a-z])/i,
      /(?:^|[^а-яё])(?:долл?ар[а-яё]*|долл?\.?|долар[а-яё]*|бакс[а-яё]*|у\.?\s?е\.?)(?=$|[^а-яё])/i,
    ],
  ],
  [
    'EUR',
    [
      /€/i,
      /(?:^|[^a-z])(?:eur|euros?|euroi)(?=$|[^a-z])/i,
      /(?:^|[^а-яё])(?:евро|евр\.?|еуро)(?=$|[^а-яё])/i,
    ],
  ],
  [
    'MDL',
    [
      /(?:^|[^a-z])(?:mdl|leu(?:lui)?|lei|moldovan\s+le[ui])(?=$|[^a-z])/i,
      /(?:^|[^а-яё])(?:ле[йяи]|леев|леях|молд\.?\s*ле[йяи]|молдавск[а-яё]*\s+ле[а-яё]*)(?=$|[^а-яё])/i,
    ],
  ],
  [
    'RUB',
    [
      /₽/i,
      /(?:^|[^a-z])(?:rub|rur|rubles?)(?=$|[^a-z])/i,
      /(?:^|[^а-яё])(?:рубл[а-яё]*|руб\.?)(?=$|[^а-яё])/i,
    ],
  ],
];

export function normalizeCurrencyCode(raw?: string | null): ExtendedCurrency | null {
  if (!raw) return null;
  const s = raw.trim();
  if (!s) return null;
  for (const [code, patterns] of CURRENCY_PATTERNS) {
    if (patterns.some((re) => re.test(s))) {
      return code;
    }
  }
  return null;
}

/**
 * Конвертирует пользовательский бюджет в внутренний порог max_price_night_rub (цена за весь номер/тур в сутки),
 * учитывая валюту, период (сутки vs весь тур) и состав гостей (общий бюджет vs на человека).
 */
export async function convertBudgetToMaxRubPerNight(
  input: BudgetConversionInput
): Promise<BudgetConversionResult> {
  const fx = await getFxRatesSnapshot();
  const effectiveNights = Math.max(1, Math.min(60, Math.round(input.nights ?? 7)));
  const adults = Math.max(1, Math.min(12, Math.round(input.adults ?? 2)));
  const children = Math.max(0, Math.min(10, Math.round(input.children ?? 0)));
  const effectiveGuests = adults + children;

  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    return {
      ok: false,
      clarification_reason: 'invalid_amount',
      effective_nights: effectiveNights,
      effective_guests: effectiveGuests,
      fx_updated_at: fx.updatedAt,
    };
  }

  const parsedCurrency = normalizeCurrencyCode(input.currency);
  if (!parsedCurrency && !input.defaultCurrency) {
    return {
      ok: false,
      ambiguous: true,
      clarification_reason: 'missing_currency',
      effective_nights: effectiveNights,
      effective_guests: effectiveGuests,
      fx_updated_at: fx.updatedAt,
    };
  }

  const currencyUsed: ExtendedCurrency = parsedCurrency ?? input.defaultCurrency ?? 'EUR';
  const scopeUsed: BudgetScope = input.scope ?? 'total_trip';
  const rate = fx.rates[currencyUsed] ?? FX_CONFIG.rates_from_rub[currencyUsed];

  let groupTotalInCurrency: number;
  if (scopeUsed === 'per_night') {
    groupTotalInCurrency = input.amount * effectiveNights;
  } else if (scopeUsed === 'per_person_per_night') {
    groupTotalInCurrency = input.amount * effectiveGuests * effectiveNights;
  } else if (scopeUsed === 'per_person_total') {
    groupTotalInCurrency = input.amount * effectiveGuests;
  } else {
    groupTotalInCurrency = input.amount;
  }

  const maxPriceNightRub = Math.max(1, Math.floor(groupTotalInCurrency / (effectiveNights * rate)));
  const formattedAmount = Math.round(input.amount).toLocaleString('ru-RU');
  const symbol =
    currencyUsed === 'USD'
      ? '$'
      : currencyUsed === 'EUR'
        ? '€'
        : currencyUsed === 'MDL'
          ? ' MDL'
          : ' ₽';

  const amountLabel =
    currencyUsed === 'USD' || currencyUsed === 'EUR' ? `${symbol}${formattedAmount}` : `${formattedAmount}${symbol}`;

  const scopeSuffix =
    scopeUsed === 'per_night'
      ? 'за ночь'
      : scopeUsed === 'per_person_per_night'
        ? 'с чел./ночь'
        : scopeUsed === 'per_person_total'
          ? `с чел. за ${effectiveNights} ноч.`
          : `за ${effectiveNights} ноч.`;

  return {
    ok: true,
    max_price_night_rub: maxPriceNightRub,
    currency_used: currencyUsed,
    scope_used: scopeUsed,
    effective_nights: effectiveNights,
    effective_guests: effectiveGuests,
    formatted_label: `до ${amountLabel} ${scopeSuffix}`,
    fx_updated_at: fx.updatedAt,
  };
}

export function formatRubAmount(
  rub: number,
  currency: ExtendedCurrency,
  fx?: FxRatesSnapshot
): string {
  const rate = fx?.rates[currency] ?? FX_CONFIG.rates_from_rub[currency];
  const val = Math.round(rub * rate).toLocaleString('ru-RU');
  if (currency === 'USD') return `$${val}`;
  if (currency === 'EUR') return `€${val}`;
  if (currency === 'MDL') return `${val} MDL`;
  return `${val} ₽`;
}

const NON_BUDGET_UNIT_RE =
  /^\s*(?:м|км|m|km|мин|ч|час|h|hours?|ноч[а-яё]*|nights?|nop[țt][a-zăâîșț]*|дн[а-яё]*|days?|zile|недел[а-яё]*|weeks?|s[ăa]pt[a-zăâîșț]*|год[а-яё]*|years?|звезд[а-яё]*|stars?|stele|★|\*|чел[а-яё]*|взр[а-яё]*|дет[а-яё]*|pers[a-zăâîșț]*|guests?|вариант[а-яё]*|отел[а-яё]*|hotels?|options?|мест[а-яё]*|бал[а-яё]*|\/10|%)(?=$|[^a-zа-яёăâîșț])/i;

/**
 * Быстро (без вызова LLM) определяет, указал ли пользователь бюджетную сумму
 * БЕЗ валюты (например: "хочу отдохнуть за 2000", "до 1500 в Турции", "2000").
 */
export function detectAmbiguousBudgetFastPath(
  message: string
): { amount: number; amountLabel: string } | null {
  const trimmed = message.trim();
  if (!trimmed) return null;

  // Если валюта уже явно присутствует (символ или слово на RU | RO | EN), fast-path не нужен
  if (normalizeCurrencyCode(trimmed) !== null) return null;

  // Очищаем даты и дробные рейтинги, чтобы не путать с суммой бюджета
  const scrubbed = trimmed
    .replace(/\b20\d{2}-\d{2}-\d{2}\b/g, ' ')
    .replace(/\b\d{1,2}\.\d{1,2}(?:\.\d{2,4})?\b/g, ' ')
    .replace(/\b\d+[.,]\d+\b/g, ' ');

  const isCleanBudgetNumber = (rawNum: string, tail: string): number | null => {
    const cleaned = rawNum.replace(/[\s\u00A0]+/g, '');
    const amount = Number(cleaned);
    if (!Number.isInteger(amount) || amount < 50 || amount > 10_000_000) return null;
    if (NON_BUDGET_UNIT_RE.test(tail)) return null;
    return amount;
  };

  // 1. Чистый ввод числа, например "2000" или "1 500"
  const pureNum = scrubbed.match(/^\s*(\d[\d\s\u00A0]{1,8})\s*$/);
  if (pureNum) {
    const amount = isCleanBudgetNumber(pureNum[1], '');
    if (amount && !(amount >= 2024 && amount <= 2035)) {
      return { amount, amountLabel: amount.toLocaleString('ru-RU') };
    }
  }

  // 2. Число после явного предлога/триггера бюджета ("за 2000", "до 1500", "бюджет 1000", "up to 1200")
  const prepRegex =
    /(?:^|[^a-zа-яёăâîșț])(?:за|до|не\s+дороже|бюджет(?:\s+до|\s+в|\s+около)?|цен[аеу]?(?:\s+до)?|лимит(?:\s+до)?|около|примерно|up\s+to|under|around|within|budget(?:\s+of)?|for|buget(?:\s+de)?|p[aâ]n[aă]\s+la|de)\s+(\d[\d\s\u00A0]{1,8})/gi;

  let m: RegExpExecArray | null;
  while ((m = prepRegex.exec(scrubbed)) !== null) {
    const tail = scrubbed.slice(m.index + m[0].length);
    const amount = isCleanBudgetNumber(m[1], tail);
    if (amount && !(amount >= 2024 && amount <= 2035)) {
      return { amount, amountLabel: amount.toLocaleString('ru-RU') };
    }
  }

  // 3. Общий запрос с суммой >= 100 без предлога ("хочу отдохнуть 2000", "отель 1500")
  const hasTravelIntent =
    /(?:отдохн|отпуск|тур|отел|поезд|бюджет|лимит|цен|vacan|hotel|holiday|trip|budget|buget|cazare)/i.test(
      scrubbed
    );
  if (hasTravelIntent) {
    const anyNumRegex = /(\d[\d\s\u00A0]{2,8})/g;
    while ((m = anyNumRegex.exec(scrubbed)) !== null) {
      const tail = scrubbed.slice(m.index + m[0].length);
      const amount = isCleanBudgetNumber(m[1], tail);
      if (amount && amount >= 100 && !(amount >= 2024 && amount <= 2035)) {
        return { amount, amountLabel: amount.toLocaleString('ru-RU') };
      }
    }
  }

  return null;
}

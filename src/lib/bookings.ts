import { getAppDb } from '@/lib/db';
import { formatBaseRubPrice, type PublicCurrency } from '@/lib/fx';
import { getHotelById } from '@/lib/hotels-repo';
import type { Lang } from '@/lib/i18n';
import { cleanText } from '@/lib/text-clean';

export type BookingStatus = 'new' | 'in_progress' | 'done' | 'cancelled';

export interface BookingInput {
  hotel_id?: unknown;
  hotel_name?: unknown;
  departure_city?: unknown;
  date_from?: unknown;
  date_to?: unknown;
  guests?: unknown;
  children?: unknown;
  nights?: unknown;
  currency?: unknown;
  total_display?: unknown;
  client_name?: unknown;
  client_contact?: unknown;
  consent_accepted?: unknown;
  website?: unknown; // Honeypot field
  turnstile_token?: unknown;
  lang?: unknown;
}

export interface ValidatedBookingPayload {
  hotelId: number;
  hotelName: string;
  departureCity: string;
  dateFrom: string;
  dateTo: string;
  guests: number;
  children: number;
  nights: number;
  totalDisplay: string;
  clientTotalDisplay: string | null;
  clientName: string;
  clientContact: string;
  consentAt: string;
}

const PHONE_RE = /^[+\d\s()-]{7,20}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const ERRORS: Record<Lang, Record<string, string>> = {
  ru: {
    invalidHotel: 'Выбранный отель не найден или недоступен для бронирования.',
    invalidName: 'Укажите корректное имя (от 2 до 80 символов).',
    invalidContact: 'Укажите корректный телефон (7–20 знаков) или email.',
    invalidGuests: 'Количество взрослых должно быть от 1 до 10.',
    invalidChildren: 'Количество детей должно быть от 0 до 6.',
    invalidNights: 'Количество ночей должно быть от 1 до 30.',
    invalidDates: 'Укажите корректные даты вылета и возвращения (не в прошлом).',
    consentRequired: 'Необходимо согласие на обработку персональных данных.',
    captchaFailed: 'Проверка защиты от ботов не пройдена. Обновите страницу и повторите.',
  },
  ro: {
    invalidHotel: 'Hotelul selectat nu a fost găsit sau nu este disponibil.',
    invalidName: 'Introduceți un nume valid (între 2 și 80 de caractere).',
    invalidContact: 'Introduceți un număr de telefon valid (7–20 caractere) sau un email.',
    invalidGuests: 'Numărul de adulți trebuie să fie între 1 și 10.',
    invalidChildren: 'Numărul de copii trebuie să fie între 0 și 6.',
    invalidNights: 'Numărul de nopți trebuie să fie între 1 și 30.',
    invalidDates: 'Selectați date valide de plecare și întoarcere (nu în trecut).',
    consentRequired: 'Este necesar acordul pentru prelucrarea datelor cu caracter personal.',
    captchaFailed: 'Verificarea anti-bot a eșuat. Reîncărcați pagina și încercați din nou.',
  },
  en: {
    invalidHotel: 'Selected hotel was not found or is unavailable for booking.',
    invalidName: 'Please enter a valid name (2–80 characters).',
    invalidContact: 'Please provide a valid phone number (7–20 chars) or email address.',
    invalidGuests: 'Adults count must be between 1 and 10.',
    invalidChildren: 'Children count must be between 0 and 6.',
    invalidNights: 'Nights count must be between 1 and 30.',
    invalidDates: 'Please provide valid travel dates (departure cannot be in the past).',
    consentRequired: 'Please accept the personal data processing consent.',
    captchaFailed: 'Anti-bot verification failed. Please refresh and try again.',
  },
};

function resolveLang(raw: unknown): Lang {
  return raw === 'ro' || raw === 'en' ? raw : 'ru';
}

function isValidCalendarDate(iso: string): boolean {
  if (!ISO_DATE_RE.test(iso)) return false;
  const parsed = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return false;
  return parsed.toISOString().slice(0, 10) === iso;
}

export async function verifyTurnstileToken(token: unknown, remoteIp: string): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  if (!secret) return true;
  if (typeof token !== 'string' || !token.trim()) return false;

  try {
    const form = new URLSearchParams();
    form.set('secret', secret);
    form.set('response', token.trim());
    if (remoteIp && remoteIp !== 'untrusted' && remoteIp !== 'unknown') {
      form.set('remoteip', remoteIp);
    }
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { success?: boolean };
    return Boolean(data.success);
  } catch (err) {
    console.error('[bookings] Turnstile verification error:', err instanceof Error ? err.message : String(err));
    return false;
  }
}

export async function validateBookingRequest(
  body: BookingInput,
  todayIso = new Date().toISOString().slice(0, 10)
): Promise<
  | { ok: true; honeypot: true }
  | { ok: true; honeypot: false; data: ValidatedBookingPayload }
  | { ok: false; status: number; error: string }
> {
  const lang = resolveLang(body.lang);
  const msg = ERRORS[lang];

  // Honeypot: если скрытое поле заполнено ботом, возвращаем успех без сохранения в БД
  if (typeof body.website === 'string' && body.website.trim().length > 0) {
    return { ok: true, honeypot: true };
  }

  if (body.consent_accepted !== true) {
    return { ok: false, status: 400, error: msg.consentRequired };
  }

  const clientName = cleanText(typeof body.client_name === 'string' ? body.client_name : '');
  if (clientName.length < 2 || clientName.length > 80) {
    return { ok: false, status: 400, error: msg.invalidName };
  }

  const clientContact = cleanText(typeof body.client_contact === 'string' ? body.client_contact : '');
  const isValidPhone = PHONE_RE.test(clientContact) && /\d{7,}/.test(clientContact.replace(/\D/g, ''));
  const isValidEmail = EMAIL_RE.test(clientContact);
  if (clientContact.length < 5 || clientContact.length > 100 || (!isValidPhone && !isValidEmail)) {
    return { ok: false, status: 400, error: msg.invalidContact };
  }

  const hotelId = Number(body.hotel_id);
  if (!Number.isInteger(hotelId) || hotelId <= 0) {
    return { ok: false, status: 400, error: msg.invalidHotel };
  }

  const hotel = await getHotelById(hotelId);
  if (!hotel) {
    return { ok: false, status: 404, error: msg.invalidHotel };
  }

  const guests = Number(body.guests ?? 2);
  if (!Number.isInteger(guests) || guests < 1 || guests > 10) {
    return { ok: false, status: 400, error: msg.invalidGuests };
  }

  const children = body.children === undefined ? 0 : Number(body.children);
  if (!Number.isInteger(children) || children < 0 || children > 6) {
    return { ok: false, status: 400, error: msg.invalidChildren };
  }

  const nights = Number(body.nights ?? 7);
  if (!Number.isInteger(nights) || nights < 1 || nights > 30) {
    return { ok: false, status: 400, error: msg.invalidNights };
  }

  const dateFrom = typeof body.date_from === 'string' ? body.date_from.trim() : '';
  const dateTo = typeof body.date_to === 'string' ? body.date_to.trim() : '';
  if (!isValidCalendarDate(dateFrom) || !isValidCalendarDate(dateTo) || dateFrom < todayIso || dateTo <= dateFrom) {
    return { ok: false, status: 400, error: msg.invalidDates };
  }

  const departureCity =
    cleanText(typeof body.departure_city === 'string' ? body.departure_city : '').slice(0, 80) ||
    'Кишинёв (RMO)';

  const currency: PublicCurrency =
    body.currency === 'USD' || body.currency === 'EUR' || body.currency === 'MDL' ? body.currency : 'MDL';

  const totalDisplay = await formatBaseRubPrice(hotel.base_price_night_rub * nights, currency);
  const clientTotalDisplay =
    typeof body.total_display === 'string' && body.total_display.trim()
      ? cleanText(body.total_display).slice(0, 64)
      : null;

  return {
    ok: true,
    honeypot: false,
    data: {
      hotelId: hotel.id,
      hotelName: hotel.name,
      departureCity,
      dateFrom,
      dateTo,
      guests,
      children,
      nights,
      totalDisplay,
      clientTotalDisplay,
      clientName,
      clientContact,
      consentAt: new Date().toISOString(),
    },
  };
}

export async function createBookingRecord(payload: ValidatedBookingPayload): Promise<number> {
  const db = await getAppDb();
  const res = await db.run(
    `INSERT INTO bookings (
      hotel_id, hotel_name, departure_city, date_from, date_to,
      guests, children, nights, total_display, client_total_display,
      client_name, client_contact, status, consent_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', ?, ?)`,
    [
      payload.hotelId,
      payload.hotelName,
      payload.departureCity,
      payload.dateFrom,
      payload.dateTo,
      payload.guests,
      payload.children,
      payload.nights,
      payload.totalDisplay,
      payload.clientTotalDisplay,
      payload.clientName,
      payload.clientContact,
      payload.consentAt,
      new Date().toISOString(),
    ]
  );
  return Number(res.lastInsertRowid);
}

export async function notifyBookingTelegram(bookingId: number, payload: ValidatedBookingPayload): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = process.env.TELEGRAM_CHAT_ID?.trim();
  if (!token || !chatId) return;

  const lines = [
    `🧳 Новая заявка #${bookingId} (AERO // ROUTE)`,
    `🏨 Отель: ${payload.hotelName} (ID: ${payload.hotelId})`,
    `🛫 Вылет: ${payload.departureCity}`,
    `📅 Даты: ${payload.dateFrom} — ${payload.dateTo} (${payload.nights} ноч.)`,
    `👥 Гости: ${payload.guests} взр.${payload.children > 0 ? ` + ${payload.children} дет.` : ''}`,
    `💰 Итого (сервер): ${payload.totalDisplay}`,
    `👤 Клиент: ${payload.clientName}`,
    `📞 Контакт: ${payload.clientContact}`,
  ];

  try {
    const res = await fetch(`https://api.telegram.org/bot${encodeURIComponent(token)}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text: lines.join('\n') }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) {
      const bodyText = await res.text().catch(() => '');
      console.error(`[bookings] Telegram notification failed (${res.status}):`, bodyText.slice(0, 200));
    }
  } catch (err) {
    console.error('[bookings] Telegram notification error:', err instanceof Error ? err.message : String(err));
  }
}

export async function getNewBookingsCount(): Promise<number> {
  const db = await getAppDb();
  const row = await db.get<{ c: number }>("SELECT COUNT(*) as c FROM bookings WHERE status = 'new'");
  return Number(row?.c ?? 0);
}

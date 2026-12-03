'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Check, X } from 'lucide-react';
import type { Hotel } from '@/types/travel';
import { I18N, localizeText, translateCountry, type Lang } from '@/lib/i18n';
import type { Currency } from '@/lib/travel-constants';

interface Props {
  hotel: Hotel;
  lang: Lang;
  currency: Currency;
  departureCity: string;
  dateFrom: string;
  dateTo: string;
  guests: number;
  childrenCount: number;
  nights: number;
  formatPrice: (rub: number) => string;
  onClose: () => void;
}

export default function BookingForm({
  hotel,
  lang,
  currency,
  departureCity,
  dateFrom,
  dateTo,
  guests,
  childrenCount,
  nights,
  formatPrice,
  onClose,
}: Props) {
  const t = I18N[lang];
  const [clientName, setClientName] = useState('');
  const [clientContact, setClientContact] = useState('');
  const [consent, setConsent] = useState(false);
  const [honeypot, setHoneypot] = useState('');
  const [error, setError] = useState('');
  const [serverTotal, setServerTotal] = useState('');
  const [bookingId, setBookingId] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function submitBooking(e: React.FormEvent) {
    e.preventDefault();
    if (!clientName.trim() || !clientContact.trim() || !consent) return;
    setSubmitting(true);
    setError('');
    try {
      const res = await fetch('/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hotel_id: hotel.id,
          hotel_name: hotel.name,
          departure_city: departureCity,
          date_from: dateFrom,
          date_to: dateTo,
          guests,
          children: childrenCount,
          nights,
          currency,
          lang,
          consent_accepted: consent,
          website: honeypot,
          total_display: formatPrice(hotel.base_price_night_rub * nights),
          client_name: clientName,
          client_contact: clientContact,
        }),
      });
      const data = (await res.json()) as { booking_id?: number; total_display?: string; error?: string };
      if (!res.ok) {
        setError(data.error || t.bookingErrorGeneric);
        return;
      }
      if (data.booking_id) {
        setBookingId(data.booking_id);
        setServerTotal(data.total_display || formatPrice(hotel.base_price_night_rub * nights));
      }
    } catch {
      setError(t.bookingErrorGeneric);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div>
            <span className="text-[10px] uppercase tracking-wider text-[#007A87] font-bold">
              {lang === 'ru' ? 'Бронирование тура' : lang === 'ro' ? 'Rezervare tur' : 'Tour booking'}
            </span>
            <h3 className="text-lg font-bold text-[#0F1419]">
              {lang === 'ru' ? 'Оформление заявки' : lang === 'ro' ? 'Cerere de rezervare' : 'Booking request'}
            </h3>
          </div>
          <button onClick={onClose} className="rounded-full p-1.5 hover:bg-[#F4F6F9]">
            <X className="h-5 w-5 text-[#0F1419]/60" />
          </button>
        </div>

        {bookingId ? (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 space-y-2">
            <div className="flex items-center gap-2 text-emerald-700 font-bold text-sm">
              <Check className="h-4 w-4" />
              {lang === 'ru'
                ? `Заявка #${bookingId} принята!`
                : lang === 'ro'
                  ? `Cererea #${bookingId} a fost trimisă!`
                  : `Request #${bookingId} received!`}
            </div>
            <p className="text-xs text-[#0F1419]/80">
              {hotel.name} · {translateCountry(hotel.country, lang)} · {dateFrom} — {dateTo} ·{' '}
              {serverTotal || formatPrice(hotel.base_price_night_rub * nights)}
            </p>
            <p className="text-xs text-[#0F1419]/60 pt-1">
              {lang === 'ru'
                ? 'Наш менеджер из Кишинёва свяжется с вами в течение 15 минут для подтверждения бронирования.'
                : lang === 'ro'
                  ? 'Managerul nostru din Chișinău vă va contacta în termen de 15 minute pentru confirmare.'
                  : 'Our manager from Chisinau will contact you within 15 minutes to confirm.'}
            </p>
            <button
              onClick={onClose}
              className="mt-2 w-full rounded-xl bg-[#007A87] py-2 text-xs font-semibold text-white hover:bg-[#006470]"
            >
              {lang === 'ru' ? 'Закрыть' : lang === 'ro' ? 'Închide' : 'Close'}
            </button>
          </div>
        ) : (
          <form onSubmit={submitBooking} className="space-y-3">
            <div className="rounded-xl bg-[#F4F6F9] border border-[#0F1419]/10 p-3.5 text-xs space-y-1">
              <div className="flex items-start justify-between gap-2">
                <span className="font-bold text-sm text-[#0F1419]">{hotel.name}</span>
                <span className="shrink-0 text-amber-500 font-bold">{hotel.stars}★</span>
              </div>
              <div className="text-[#0F1419]/70">
                {translateCountry(hotel.country, lang)}, {localizeText(hotel.city, lang)}
              </div>
              <div className="text-[#0F1419]/70 pt-1">
                🛫 {departureCity} · {dateFrom} — {dateTo} · {nights}{' '}
                {lang === 'ru' ? 'ночей' : lang === 'ro' ? 'nopți' : 'nights'} · {guests}{' '}
                {lang === 'ru' ? 'чел.' : lang === 'ro' ? 'pers.' : 'guests'}
              </div>
              <div className="pt-2 border-t border-[#0F1419]/10 flex items-baseline justify-between">
                <span className="text-[#0F1419]/60">
                  {lang === 'ru' ? 'Итого за тур:' : lang === 'ro' ? 'Total tur:' : 'Total tour:'}
                </span>
                <span className="text-lg font-bold text-[#D96B27]">
                  {formatPrice(hotel.base_price_night_rub * nights)}
                </span>
              </div>
            </div>

            <div className="space-y-2">
              <div className="sr-only" aria-hidden="true">
                <input
                  type="text"
                  name="website"
                  tabIndex={-1}
                  autoComplete="off"
                  value={honeypot}
                  onChange={(e) => setHoneypot(e.target.value)}
                />
              </div>
              <input
                required
                minLength={2}
                maxLength={80}
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder={lang === 'ru' ? 'Ваше имя' : lang === 'ro' ? 'Numele dvs.' : 'Your name'}
                className="w-full rounded-xl border border-[#0F1419]/15 px-3.5 py-2.5 text-xs sm:text-sm outline-none focus:border-[#007A87]"
              />
              <input
                required
                minLength={5}
                maxLength={100}
                value={clientContact}
                onChange={(e) => setClientContact(e.target.value)}
                placeholder={lang === 'ru' ? 'Телефон или email' : lang === 'ro' ? 'Telefon sau email' : 'Phone or email'}
                className="w-full rounded-xl border border-[#0F1419]/15 px-3.5 py-2.5 text-xs sm:text-sm outline-none focus:border-[#007A87]"
              />
              <label className="flex items-start gap-2 pt-1 text-[11px] text-[#0F1419]/75 cursor-pointer">
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                  className="mt-0.5 rounded border-[#0F1419]/30 text-[#007A87] focus:ring-[#007A87]"
                />
                <span>
                  {t.bookingConsentPrefix}
                  <Link
                    href="/privacy"
                    target="_blank"
                    rel="noreferrer"
                    className="text-[#007A87] underline hover:text-[#005f69]"
                  >
                    {t.bookingPrivacyLink}
                  </Link>
                  {t.bookingConsentSuffix}
                </span>
              </label>
            </div>

            {error && (
              <div className="rounded-xl bg-[#D96B27]/10 border border-[#D96B27]/35 px-3 py-2 text-xs text-[#9f3f06]">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || !consent}
              className="w-full rounded-xl bg-[#D96B27] py-3 text-xs sm:text-sm font-semibold text-white hover:bg-[#c25b1d] disabled:opacity-50 transition-colors shadow-sm"
            >
              {submitting
                ? lang === 'ru'
                  ? 'Отправка...'
                  : lang === 'ro'
                    ? 'Se trimite...'
                    : 'Sending...'
                : lang === 'ru'
                  ? 'Забронировать тур'
                  : lang === 'ro'
                    ? 'Trimite cererea'
                    : 'Book tour'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

'use client';

import React, { useState } from 'react';
import { X } from 'lucide-react';
import type { Hotel } from '@/types/travel';
import { I18N, localizeText, translateCountry, type Lang } from '@/lib/i18n';
import {
  formatSourceUrl,
  getHotelImageSrc,
  handleHotelImageError,
} from '@/lib/travel-constants';

interface Props {
  hotel: Hotel;
  lang: Lang;
  nights: number;
  translatingHotel: boolean;
  formatPrice: (rub: number) => string;
  onBook: (hotel: Hotel) => void;
  onClose: () => void;
}

export default function HotelDetailModal({
  hotel,
  lang,
  nights,
  translatingHotel,
  formatPrice,
  onBook,
  onClose,
}: Props) {
  const t = I18N[lang];
  const [showFullInfo, setShowFullInfo] = useState(false);
  const [infoTab, setInfoTab] = useState<'overview' | 'rooms' | 'infra'>('overview');

  const fmtMetric = (val: number) =>
    hotel.data_quality === 'needs_verification' || val <= 0 ? t.noData : val.toFixed(1);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 sm:p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-2xl overflow-hidden rounded-t-2xl sm:rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="max-h-[88vh] overflow-y-auto p-5 space-y-4">
          <img
            src={getHotelImageSrc(hotel)}
            alt={hotel.name}
            onError={(e) => handleHotelImageError(e, hotel.country)}
            style={{ height: '192px', width: '100%', objectFit: 'cover' }}
            className="rounded-xl bg-[#F4F6F9]"
          />

          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="text-xs font-semibold text-[#007A87]">
                {translateCountry(hotel.country, lang)}, {localizeText(hotel.city, lang)} · {hotel.stars}★
              </div>
              <div className="flex items-center gap-2.5 mt-0.5">
                <h3 className="text-xl font-bold">{hotel.name}</h3>
                {hotel.needs_rescore === 1 || (!hotel.google_score && !hotel.tripadvisor_score && !hotel.tophotels_score) ? (
                  <span
                    title={t.ratingPending}
                    className="rounded-lg bg-amber-500/15 border border-amber-500/30 px-2.5 py-1 text-xs font-semibold text-amber-700 dark:text-amber-400 flex items-center gap-1.5"
                  >
                    <span className="inline-block h-2 w-2 rounded-full bg-amber-500 animate-pulse" />
                    {t.statusNeedsRescore}
                  </span>
                ) : (
                  <span
                    title={t.avgRatingNote}
                    className="rounded-lg bg-[#D96B27] px-2 py-0.5 text-xs font-bold text-white flex items-center gap-1"
                  >
                    <span>★</span>
                    <span>{hotel.overall_score.toFixed(1)}</span>
                  </span>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5 mt-2 text-[11px]">
                <a
                  href={formatSourceUrl(hotel, 'tophotels')}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-md bg-[#F4F6F9] px-2 py-0.5 text-[#0F1419]/80 hover:bg-[#007A87]/15 hover:text-[#007A87] transition-colors"
                >
                  TopHotels: <b>{hotel.tophotels_score ? hotel.tophotels_score.toFixed(1) : '—'}</b> ↗
                </a>
                <a
                  href={formatSourceUrl(hotel, 'tripadvisor')}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-md bg-[#F4F6F9] px-2 py-0.5 text-[#0F1419]/80 hover:bg-[#007A87]/15 hover:text-[#007A87] transition-colors"
                >
                  TripAdvisor: <b>{hotel.tripadvisor_score ? hotel.tripadvisor_score.toFixed(1) : '—'}</b> ↗
                </a>
                <a
                  href={formatSourceUrl(hotel, 'google')}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-md bg-[#F4F6F9] px-2 py-0.5 text-[#0F1419]/80 hover:bg-[#007A87]/15 hover:text-[#007A87] transition-colors"
                >
                  Google: <b>{hotel.google_score ? hotel.google_score.toFixed(1) : '—'}</b> ↗
                </a>
              </div>
            </div>

            <button onClick={onClose} className="rounded-full p-1.5 hover:bg-[#F4F6F9]">
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="flex items-center justify-between rounded-xl bg-[#0F1419] text-white p-3.5">
            <div>
              <div className="text-[11px] text-white/60">
                {lang === 'ru' ? `Проживание (${nights} ночей)` : lang === 'ro' ? `Cazare (${nights} nopți)` : `Stay (${nights} nights)`}
              </div>
              <div className="text-lg font-bold text-[#D96B27]">
                {formatPrice(hotel.base_price_night_rub * nights)}
              </div>
            </div>
            <button
              onClick={() => onBook(hotel)}
              className="rounded-full bg-[#D96B27] px-4 py-2 text-xs font-semibold text-white hover:bg-[#c25b1d] transition-colors"
            >
              {lang === 'ru' ? 'Забронировать тур' : lang === 'ro' ? 'Rezervă turul' : 'Book tour'}
            </button>
          </div>

          <p className="text-sm text-[#0F1419]/80">
            {lang === 'ru'
              ? hotel.pitch_ru || hotel.agent_summary.pitch
              : lang === 'ro'
                ? hotel.pitch_ro || localizeText(hotel.agent_summary.pitch, lang)
                : hotel.pitch_en || localizeText(hotel.agent_summary.pitch, lang)}
            {translatingHotel && (
              <span className="ml-2 inline-block text-[11px] text-[#007A87]">
                {lang === 'ru' ? 'Переводится...' : lang === 'ro' ? 'Se traduce...' : 'Translating...'}
              </span>
            )}
          </p>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 text-xs">
            <div className="rounded-xl bg-[#F4F6F9] p-3">
              <div className="font-semibold text-[#007A87]">{t.food} ({fmtMetric(hotel.food_score)})</div>
              <p className="mt-1 text-[#0F1419]/75">{localizeText(hotel.agent_summary.food_note, lang)}</p>
            </div>
            <div className="rounded-xl bg-[#F4F6F9] p-3">
              <div className="font-semibold text-[#007A87]">{t.beach} ({fmtMetric(hotel.beach_score)})</div>
              <p className="mt-1 text-[#0F1419]/75">{localizeText(hotel.agent_summary.beach_note, lang)}</p>
            </div>
            <div className="rounded-xl bg-[#F4F6F9] p-3">
              <div className="font-semibold text-[#007A87]">{t.location}</div>
              <p className="mt-1 text-[#0F1419]/75">{localizeText(hotel.agent_summary.surroundings_note, lang)}</p>
              <a
                href={`https://www.google.com/maps?q=${hotel.lat},${hotel.lng}`}
                target="_blank"
                rel="noreferrer"
                className="mt-1.5 inline-block text-[11px] font-semibold text-[#007A87] underline"
              >
                {t.openMap}
              </a>
            </div>
            <div className="rounded-xl bg-[#D96B27]/10 border border-[#D96B27]/25 p-3">
              <div className="font-semibold text-[#D96B27]">{t.honestCons}</div>
              <p className="mt-1 text-[#0F1419]/80">{localizeText(hotel.agent_summary.honest_cons, lang)}</p>
            </div>
          </div>

          <div>
            <button
              onClick={() => setShowFullInfo((v) => !v)}
              className="w-full rounded-xl border border-[#007A87]/30 bg-[#007A87]/5 py-2.5 text-xs font-semibold text-[#007A87] hover:bg-[#007A87]/10 transition-colors"
            >
              {showFullInfo
                ? lang === 'ru'
                  ? 'Скрыть полное описание ▲'
                  : lang === 'ro'
                    ? 'Ascunde descrierea completă ▲'
                    : 'Hide full info ▲'
                : lang === 'ru'
                  ? 'Подробнее об отеле (номера, инфраструктура, условия) ▼'
                  : lang === 'ro'
                    ? 'Detalii complete (camere, infrastructură, condiții) ▼'
                    : 'Full hotel info (rooms, facilities, policies) ▼'}
            </button>

            {showFullInfo && (
              <div className="mt-3 rounded-xl border border-[#0F1419]/10 bg-[#F4F6F9] p-3.5 text-xs space-y-3 text-[#0F1419]/85">
                <div className="flex gap-1.5 border-b border-[#0F1419]/10 pb-2 overflow-x-auto">
                  {(
                    [
                      ['overview', lang === 'ru' ? 'Об отеле' : lang === 'ro' ? 'Despre hotel' : 'About hotel'],
                      ['rooms', lang === 'ru' ? 'Номера' : lang === 'ro' ? 'Camere' : 'Rooms'],
                      ['infra', lang === 'ru' ? 'Питание и услуги' : lang === 'ro' ? 'Mâncare & servicii' : 'Dining & services'],
                    ] as const
                  ).map(([tabId, label]) => (
                    <button
                      key={tabId}
                      onClick={() => setInfoTab(tabId)}
                      className={`shrink-0 rounded-lg px-2.5 py-1 font-semibold transition-colors ${
                        infoTab === tabId ? 'bg-[#007A87] text-white' : 'bg-white text-[#0F1419]/70 hover:text-[#0F1419]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {(() => {
                  const raw =
                    lang === 'ru'
                      ? hotel.full_description_ru || hotel.full_description || ''
                      : lang === 'ro'
                        ? hotel.full_description_ro || hotel.full_description || ''
                        : hotel.full_description_en || hotel.full_description || '';
                  const sections = raw.split(/\n{2,}/).map((b) => {
                    const lines = b.split('\n');
                    const head = lines[0]?.endsWith(':') ? lines[0] : '';
                    const body = (head ? lines.slice(1) : lines).join('\n').trim();
                    return { head, body };
                  });

                  const pick = (prefixes: string[]) =>
                    sections.filter((s) => prefixes.some((p) => s.head.startsWith(p) || (!s.head && prefixes.includes('Об отеле'))));

                  const activeSections =
                    infoTab === 'overview'
                      ? pick(['Об отеле', 'Преимущества', 'Дополнительно', 'Despre hotel', 'Avantaje', 'Suplimentar', 'About hotel', 'Highlights', 'Additional info'])
                      : infoTab === 'rooms'
                        ? pick(['Номера', 'Camere', 'Rooms'])
                        : pick(['Питание', 'Инфраструктура', 'Mâncare', 'Infrastructură', 'Dining', 'Facilities']);

                  const listToRender = activeSections.length > 0 ? activeSections : sections;

                  return (
                    <div className="leading-relaxed space-y-3">
                      {listToRender.map((sec, idx) => {
                        const hasBullets = sec.body.includes('•');
                        const items = hasBullets
                          ? Array.from(
                              new Set(
                                sec.body
                                  .split('•')
                                  .map((s) => s.replace(/^[;\s]+|[;\s]+$/g, '').trim())
                                  .filter(Boolean)
                              )
                            )
                          : [];
                        return (
                          <div key={idx} className="space-y-1.5">
                            {sec.head && <div className="font-bold text-[#0F1419]">{localizeText(sec.head, lang)}</div>}
                            {hasBullets ? (
                              <div className="flex flex-wrap gap-1.5">
                                {items.map((item, i) => (
                                  <span
                                    key={i}
                                    className="rounded-lg border border-[#0F1419]/10 bg-white px-2.5 py-1 text-[11px] text-[#0F1419]/85"
                                  >
                                    {localizeText(item, lang)}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <div className="whitespace-pre-line text-[#0F1419]/80">{localizeText(sec.body, lang)}</div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

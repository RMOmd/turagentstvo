'use client';

import React from 'react';
import { Landmark, MapPin, Scale, Utensils, Volume2, Waves } from 'lucide-react';
import type { Hotel } from '@/types/travel';
import { I18N, localizeText, translateCountry, type Lang } from '@/lib/i18n';
import { getHotelImageSrc, handleHotelImageError } from '@/lib/travel-constants';

interface Props {
  hotel: Hotel;
  lang: Lang;
  nights: number;
  fxUpdatedAt: string;
  inCompare: boolean;
  formatPrice: (rub: number) => string;
  onToggleCompare: (id: number) => void;
  onOpenDetails: (hotel: Hotel) => void;
  onOpenBooking: (hotel: Hotel) => void;
}

export default function HotelCard({
  hotel: h,
  lang,
  nights,
  fxUpdatedAt,
  inCompare,
  formatPrice,
  onToggleCompare,
  onOpenDetails,
  onOpenBooking,
}: Props) {
  const t = I18N[lang];
  const fmtMetric = (val: number) => (h.data_quality === 'needs_verification' || val <= 0 ? t.noData : val.toFixed(1));
  const fmtSeaDist =
    h.data_quality === 'needs_verification' || h.sea_distance_m <= 0
      ? t.noData
      : h.sea_distance_m < 1000
        ? `${h.sea_distance_m}м`
        : `${(h.sea_distance_m / 1000).toFixed(0)}км`;

  return (
    <article className="flex flex-col justify-between overflow-hidden rounded-2xl border border-[#0F1419]/10 bg-white shadow-sm hover:border-[#007A87]/40 transition-colors">
      <div onClick={() => onOpenDetails(h)} className="h-36 w-full cursor-pointer overflow-hidden bg-[#F4F6F9]">
        <img
          src={getHotelImageSrc(h)}
          alt={h.name}
          loading="lazy"
          className="h-full w-full object-cover transition-transform duration-300 hover:scale-[1.02]"
          onError={(e) => handleHotelImageError(e, h.country)}
        />
      </div>

      <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
        <div className="space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1 text-[11px] font-medium text-[#007A87]">
                <MapPin className="h-3 w-3 shrink-0" />
                <span className="truncate">
                  {translateCountry(h.country, lang)}, {localizeText(h.city, lang)}
                </span>
                <span className="shrink-0 text-[#D96B27] font-semibold">· {h.stars}★</span>
              </div>
              <h3
                onClick={() => onOpenDetails(h)}
                className="text-base font-semibold mt-0.5 cursor-pointer hover:text-[#007A87] line-clamp-1"
              >
                {h.name}
              </h3>
            </div>

            {h.needs_rescore === 1 || (!h.google_score && !h.tripadvisor_score && !h.tophotels_score) ? (
              <span
                title={t.ratingPending}
                className="shrink-0 rounded-lg bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-400 flex items-center gap-1"
              >
                <span className="inline-block h-1.5 w-1.5 rounded-full bg-amber-500 animate-pulse" />
                {t.statusNeedsRescore}
              </span>
            ) : (
              <div className="shrink-0 text-right">
                <span
                  title={t.avgRatingNote}
                  className="rounded-lg bg-[#D96B27] px-2 py-0.5 text-xs font-bold text-white inline-flex items-center gap-1"
                >
                  <span>★</span>
                  <span>{(h.final_score_10 ?? h.overall_score).toFixed(1)}</span>
                  <span className="text-[10px] font-normal opacity-80">/10</span>
                </span>
                {Number(h.total_reviews || 0) > 0 && (
                  <div className="text-[10px] text-[#0F1419]/55 mt-0.5">
                    {Number(h.total_reviews).toLocaleString('ru-RU')} {t.reviewsWord}
                  </div>
                )}
              </div>
            )}
          </div>

          {h.nearest_event && (
            <div className="rounded-lg bg-[#007A87]/10 border border-[#007A87]/25 px-2.5 py-1 text-[11px] text-[#0F1419] flex items-center justify-between gap-2">
              <span className="truncate font-medium">🎵 {h.nearest_event.title}</span>
              <span className="shrink-0 font-bold text-[#007A87]">
                {h.nearest_event_distance_km} {lang === 'en' ? 'km' : 'км'}
              </span>
            </div>
          )}

          <p className="text-xs text-[#0F1419]/75 line-clamp-2">
            {lang === 'ru'
              ? h.pitch_ru || h.agent_summary.pitch
              : lang === 'ro'
                ? h.pitch_ro || localizeText(h.agent_summary.pitch, lang)
                : h.pitch_en || localizeText(h.agent_summary.pitch, lang)}
          </p>

          <div className="grid grid-cols-4 gap-1.5 text-[11px]">
            <div className="rounded-lg bg-[#F4F6F9] px-2 py-1">
              <div className="text-[#0F1419]/50 flex items-center gap-0.5">
                <Utensils className="h-2.5 w-2.5" /> {t.food}
              </div>
              <div className="font-semibold">{fmtMetric(h.food_score)}</div>
            </div>
            <div className="rounded-lg bg-[#F4F6F9] px-2 py-1">
              <div className="text-[#0F1419]/50 flex items-center gap-0.5">
                <Waves className="h-2.5 w-2.5" /> {t.beach}
              </div>
              <div className="font-semibold">{fmtMetric(h.beach_score)}</div>
            </div>
            <div className="rounded-lg bg-[#F4F6F9] px-2 py-1">
              <div className="text-[#0F1419]/50 flex items-center gap-0.5">
                <Volume2 className="h-2.5 w-2.5" /> {t.quiet}
              </div>
              <div className="font-semibold">{fmtMetric(h.quiet_score)}</div>
            </div>
            <div className="rounded-lg bg-[#F4F6F9] px-2 py-1">
              <div className="text-[#0F1419]/50 flex items-center gap-0.5">
                <Landmark className="h-2.5 w-2.5" /> {t.sea}
              </div>
              <div className="font-semibold">{fmtSeaDist}</div>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-[#0F1419]/5 pt-3">
          <div>
            <div className="text-sm font-bold text-[#0F1419]">{formatPrice(h.base_price_night_rub * nights)}</div>
            <div className="text-[10px] text-[#0F1419]/50">
              {t.forNights.replace('{n}', String(nights))} · {t.fxRateNote.replace('{date}', fxUpdatedAt)}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={() => onToggleCompare(h.id)}
              className={`rounded-full p-2 border transition-colors ${
                inCompare ? 'border-[#007A87] bg-[#007A87]/10 text-[#007A87]' : 'border-[#0F1419]/15 text-[#0F1419]/60'
              }`}
              title="Сравнить"
            >
              <Scale className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={() => onOpenDetails(h)}
              className="rounded-full border border-[#0F1419]/15 px-3 py-1.5 text-xs font-medium hover:border-[#007A87]"
            >
              {t.detailsBtn}
            </button>
            <button
              onClick={() => onOpenBooking(h)}
              className="rounded-full bg-[#0F1419] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#D96B27] transition-colors"
            >
              {t.tourBtn}
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}

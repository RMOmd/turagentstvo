'use client';

import React from 'react';
import type { Hotel } from '@/types/travel';
import { I18N, type Lang } from '@/lib/i18n';

interface Props {
  hotels: Hotel[];
  lang: Lang;
  nights: number;
  formatPrice: (rub: number) => string;
  onClear: () => void;
}

export default function CompareBar({ hotels, lang, nights, formatPrice, onClear }: Props) {
  if (hotels.length === 0) return null;
  const t = I18N[lang];

  const fmtMetric = (h: Hotel, val: number) =>
    h.data_quality === 'needs_verification' || val <= 0 ? t.noData : val.toFixed(1);
  const fmtSeaDist = (h: Hotel) =>
    h.data_quality === 'needs_verification' || h.sea_distance_m <= 0
      ? t.noData
      : h.sea_distance_m < 1000
        ? `${h.sea_distance_m}м`
        : `${(h.sea_distance_m / 1000).toFixed(0)}км`;

  return (
    <div className="rounded-2xl border border-[#007A87]/30 bg-white p-4 space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold">Сравнение ({hotels.length}/3)</h3>
        <button onClick={onClear} className="text-xs text-[#D96B27] font-medium">
          Очистить
        </button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[#0F1419]/10 text-[#0F1419]/50">
              <th className="py-1.5 pr-3">Отель</th>
              <th className="py-1.5 pr-3">Еда</th>
              <th className="py-1.5 pr-3">Пляж</th>
              <th className="py-1.5 pr-3">Море</th>
              <th className="py-1.5">За {nights} ночей</th>
            </tr>
          </thead>
          <tbody>
            {hotels.map((h) => (
              <tr key={h.id} className="border-b border-[#0F1419]/5">
                <td className="py-2 pr-3 font-medium">{h.name}</td>
                <td className="py-2 pr-3">{fmtMetric(h, h.food_score)}</td>
                <td className="py-2 pr-3">{fmtMetric(h, h.beach_score)}</td>
                <td className="py-2 pr-3">{fmtSeaDist(h)}</td>
                <td className="py-2 font-semibold">{formatPrice(h.base_price_night_rub * nights)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

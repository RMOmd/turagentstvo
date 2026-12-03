'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import type { Hotel } from '@/types/travel';
import type { Lang } from '@/lib/i18n';

interface UseHotelTranslationsInput {
  hotels: Hotel[];
  setHotels: Dispatch<SetStateAction<Hotel[]>>;
  detailHotel: Hotel | null;
  setDetailHotel: Dispatch<SetStateAction<Hotel | null>>;
  hotelQuery: string;
  page: number;
  pageSize: number;
  lang: Lang;
}

export function useHotelTranslations({
  hotels,
  setHotels,
  detailHotel,
  setDetailHotel,
  hotelQuery,
  page,
  pageSize,
  lang,
}: UseHotelTranslationsInput) {
  const [translatingHotel, setTranslatingHotel] = useState(false);
  const requestedTranslationsRef = useRef<Set<string>>(new Set());

  const detailHotelId = detailHotel?.id;

  useEffect(() => {
    if (!detailHotelId || !detailHotel) return;
    const hasCyrillic = (s: string) => /[а-яА-ЯёЁ]/.test(s);
    const needsTx = (txt: string | null | undefined) => {
      if (!txt?.trim()) return false;
      if (lang === 'ru') return !hasCyrillic(txt);
      if (lang === 'en') return hasCyrillic(txt);
      return true;
    };

    const hasDesc =
      lang === 'ru'
        ? Boolean(detailHotel.full_description_ru) || !needsTx(detailHotel.full_description)
        : lang === 'ro'
          ? Boolean(detailHotel.full_description_ro)
          : Boolean(detailHotel.full_description_en) || !needsTx(detailHotel.full_description);
    const hasPitch =
      lang === 'ru'
        ? Boolean(detailHotel.pitch_ru) || !needsTx(detailHotel.agent_summary.pitch)
        : lang === 'ro'
          ? Boolean(detailHotel.pitch_ro)
          : Boolean(detailHotel.pitch_en) || !needsTx(detailHotel.agent_summary.pitch);

    const needsDesc = Boolean(detailHotel.full_description) && !hasDesc;
    const needsPitch = Boolean(detailHotel.agent_summary.pitch) && !hasPitch;
    if (!needsDesc && !needsPitch) return;

    const reqKey = `detail_${detailHotelId}_${lang}`;
    if (requestedTranslationsRef.current.has(reqKey)) return;
    requestedTranslationsRef.current.add(reqKey);

    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) setTranslatingHotel(true);
    });

    fetch(`/api/hotels/${detailHotelId}/translate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lang }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { pitch?: string; full_description?: string } | null) => {
        if (cancelled || !data) return;
        const patch: Partial<Hotel> =
          lang === 'ru'
            ? { pitch_ru: data.pitch ?? detailHotel.pitch_ru, full_description_ru: data.full_description ?? detailHotel.full_description_ru }
            : lang === 'ro'
              ? { pitch_ro: data.pitch ?? detailHotel.pitch_ro, full_description_ro: data.full_description ?? detailHotel.full_description_ro }
              : { pitch_en: data.pitch ?? detailHotel.pitch_en, full_description_en: data.full_description ?? detailHotel.full_description_en };
        setDetailHotel((prev) => (prev && prev.id === detailHotelId ? { ...prev, ...patch } : prev));
        setHotels((prev) => prev.map((h) => (h.id === detailHotelId ? { ...h, ...patch } : h)));
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setTranslatingHotel(false);
      });

    return () => {
      cancelled = true;
    };
  }, [detailHotelId, detailHotel, lang, setDetailHotel, setHotels]);

  const pagedHotelIds = useMemo(() => {
    const filtered = hotels.filter((h) =>
      !hotelQuery.trim()
        ? true
        : h.name.toLowerCase().includes(hotelQuery.trim().toLowerCase()) ||
          h.city.toLowerCase().includes(hotelQuery.trim().toLowerCase())
    );
    const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
    const safePage = Math.min(page, totalPages);
    return filtered
      .slice((safePage - 1) * pageSize, safePage * pageSize)
      .map((h) => h.id)
      .join(',');
  }, [hotels, hotelQuery, page, pageSize]);

  useEffect(() => {
    if (!pagedHotelIds) return;
    const ids = pagedHotelIds.split(',').map(Number);
    const hasCyrillic = (s: string) => /[а-яА-ЯёЁ]/.test(s);

    const missingIds = hotels
      .filter((h) => ids.includes(h.id))
      .filter((h) => {
        const reqKey = `${h.id}_${lang}`;
        if (requestedTranslationsRef.current.has(reqKey)) return false;
        const pitch = h.agent_summary?.pitch?.trim();
        if (!pitch) return false;
        if (lang === 'ru') return !h.pitch_ru && !hasCyrillic(pitch);
        if (lang === 'en') return !h.pitch_en && hasCyrillic(pitch);
        return !h.pitch_ro;
      })
      .map((h) => h.id);

    if (missingIds.length === 0) return;

    missingIds.forEach((id) => requestedTranslationsRef.current.add(`${id}_${lang}`));

    let cancelled = false;
    fetch('/api/hotels/translate-batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: missingIds, lang }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { translations?: Record<number, string> } | null) => {
        if (cancelled || !data?.translations) return;
        const map = data.translations;
        setHotels((prev) =>
          prev.map((h) => {
            const tr = map[h.id];
            if (!tr) return h;
            if (lang === 'ru') return { ...h, pitch_ru: tr };
            return lang === 'ro' ? { ...h, pitch_ro: tr } : { ...h, pitch_en: tr };
          })
        );
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [pagedHotelIds, hotels, lang, setHotels]);

  return { translatingHotel };
}

'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { ArrowLeft, ExternalLink, Check, Loader2, Search, Star } from 'lucide-react';
import type { Lang } from '@/lib/i18n';
import { translateCountry } from '@/lib/i18n';

interface RatingHotelRow {
  id: number;
  name: string;
  country: string;
  city: string;
  stars: number;
  needs_rescore?: number;
  status?: 'draft' | 'published';
  data_quality?: string;
  is_closed?: number;
  closed_reason?: string | null;
  overall_score: number;
  tophotels_score: number | null;
  tripadvisor_score: number | null;
  google_score: number | null;
  total_reviews: number;
  tophotels_id: string | null;
  tophotels_url: string | null;
  tripadvisor_url: string | null;
  google_url: string | null;
  tophotels_reviews?: number | null;
  tripadvisor_reviews?: number | null;
  google_reviews?: number | null;
}

interface RowDraft {
  tophotelsUrlOrId: string;
  tripadvisorScore: string;
  tripadvisorReviews: string;
  tripadvisorUrl: string;
  googleScore: string;
  googleReviews: string;
  googleUrl: string;
}

const LABELS: Record<
  Lang,
  {
    back: string;
    title: string;
    subtitle: string;
    allCountries: string;
    searchPlaceholder: string;
    filterAll: string;
    filterUnrated: string;
    filterMissingAny: string;
    filterVerified: string;
    filterDrafts: string;
    badgeNeedsAudit: string;
    badgeVerified: string;
    badgeDraft: string;
    publishBtn: string;
    unpublishBtn: string;
    markForAudit: string;
    unmarkAudit: string;
    copyUnrated: string;
    copied: string;
    statsTotal: string;
    statsVerified: string;
    statsUnrated: string;
    found: string;
    save: string;
    saved: string;
    thPlaceholder: string;
    score5: string;
    reviews: string;
    prev: string;
    next: string;
  }
> = {
  ru: {
    back: 'На главную',
    title: 'Контроль и сбор рейтингов отелей',
    subtitle: 'Управление аудитом, открытие поиска в 1 клик, вставка ссылок TopHotels / TripAdvisor / Google и отметка отелей на перепроверку.',
    allCountries: 'Все страны',
    searchPlaceholder: 'Поиск по названию или городу...',
    filterAll: 'Все отели',
    filterUnrated: '⚠️ На перепроверку',
    filterMissingAny: 'Не хватает оценок',
    filterVerified: '✓ Проверенные',
    filterDrafts: '📝 Черновики',
    badgeNeedsAudit: 'На перепроверку',
    badgeVerified: 'Проверен',
    badgeDraft: 'Черновик',
    publishBtn: 'Опубликовать',
    unpublishBtn: 'В черновик',
    markForAudit: 'Пометить на проверку',
    unmarkAudit: 'Снять пометку',
    copyUnrated: 'Скопировать список на проверку',
    copied: 'Скопировано в буфер!',
    statsTotal: 'Всего отелей',
    statsVerified: 'Проверено',
    statsUnrated: 'На перепроверку',
    found: 'Найдено отелей:',
    save: 'Сохранить',
    saved: 'Сохранено',
    thPlaceholder: 'URL или al171357',
    score5: 'Оценка /5',
    reviews: 'Отзывов',
    prev: 'Назад',
    next: 'Вперёд',
  },
  ro: {
    back: 'Acasă',
    title: 'Controlul și colectarea notelor',
    subtitle: 'Gestionarea verificării, căutare într-un clic, inserarea linkurilor TopHotels / TripAdvisor / Google și marcarea pentru reverificare.',
    allCountries: 'Toate țările',
    searchPlaceholder: 'Caută după nume sau stațiune...',
    filterAll: 'Toate hotelurile',
    filterUnrated: '⚠️ De reverificat',
    filterMissingAny: 'Lipsesc evaluări',
    filterVerified: '✓ Verificate',
    filterDrafts: '📝 Ciorne',
    badgeNeedsAudit: 'De verificat',
    badgeVerified: 'Verificat',
    badgeDraft: 'Ciornă',
    publishBtn: 'Publică',
    unpublishBtn: 'În ciornă',
    markForAudit: 'Marchează pt. verificare',
    unmarkAudit: 'Elimină marcajul',
    copyUnrated: 'Copiază lista de verificat',
    copied: 'Copiat în clipboard!',
    statsTotal: 'Total hoteluri',
    statsVerified: 'Verificate',
    statsUnrated: 'De reverificat',
    found: 'Hoteluri găsite:',
    save: 'Salvează',
    saved: 'Salvat',
    thPlaceholder: 'URL sau al171357',
    score5: 'Notă /5',
    reviews: 'Recenzii',
    prev: 'Înapoi',
    next: 'Înainte',
  },
  en: {
    back: 'Back to catalog',
    title: 'Hotel Ratings Audit & Collector',
    subtitle: 'Manage audit status, 1-click searches, paste TopHotels / TripAdvisor / Google links and mark unrated hotels for re-check.',
    allCountries: 'All countries',
    searchPlaceholder: 'Search by hotel or city...',
    filterAll: 'All hotels',
    filterUnrated: '⚠️ Needs audit',
    filterMissingAny: 'Missing some scores',
    filterVerified: '✓ Verified',
    filterDrafts: '📝 Drafts',
    badgeNeedsAudit: 'Needs audit',
    badgeVerified: 'Verified',
    badgeDraft: 'Draft',
    publishBtn: 'Publish',
    unpublishBtn: 'To draft',
    markForAudit: 'Mark for audit',
    unmarkAudit: 'Remove audit mark',
    copyUnrated: 'Copy unrated list',
    copied: 'Copied to clipboard!',
    statsTotal: 'Total hotels',
    statsVerified: 'Verified',
    statsUnrated: 'Needs audit',
    found: 'Hotels found:',
    save: 'Save',
    saved: 'Saved',
    thPlaceholder: 'URL or al171357',
    score5: 'Score /5',
    reviews: 'Reviews',
    prev: 'Prev',
    next: 'Next',
  },
};

const PAGE_SIZE = 25;

export default function RatingsManager({ embeddedInAdmin = false }: { embeddedInAdmin?: boolean }) {
  const [lang, setLang] = useState<Lang>('ru');
  const [hotels, setHotels] = useState<RatingHotelRow[]>([]);
  const [countries, setCountries] = useState<string[]>([]);
  const [total, setTotal] = useState(0);
  const [stats, setStats] = useState<{ total: number; unrated: number; verified: number; drafts?: number } | null>(null);
  const [country, setCountry] = useState('');
  const [q, setQ] = useState('');
  const [filterMode, setFilterMode] = useState<'unrated' | 'missing_any' | 'verified' | 'draft' | 'all'>('unrated');
  const [copied, setCopied] = useState(false);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);

  const [drafts, setDrafts] = useState<Record<number, RowDraft>>({});
  const [savingId, setSavingId] = useState<number | null>(null);
  const [togglingId, setTogglingId] = useState<number | null>(null);
  const [statusMap, setStatusMap] = useState<Record<number, { ok: boolean; msg: string }>>({});

  const t = LABELS[lang];

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams({
        limit: String(PAGE_SIZE),
        offset: String(page * PAGE_SIZE),
        status: filterMode,
      });
      if (country) sp.set('country', country);
      if (q.trim()) sp.set('q', q.trim());

      const res = await fetch(`/api/admin/ratings?${sp.toString()}`);
      const data = (await res.json()) as {
        total: number;
        hotels: RatingHotelRow[];
        countries: string[];
        stats?: { total: number; unrated: number; verified: number };
      };
      setHotels(data.hotels || []);
      setTotal(data.total || 0);
      if (data.countries) setCountries(data.countries);
      if (data.stats) setStats(data.stats);
    } finally {
      setLoading(false);
    }
  }, [country, q, filterMode, page]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function toggleRescore(h: RatingHotelRow) {
    setTogglingId(h.id);
    try {
      const res = await fetch('/api/admin/ratings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hotelId: h.id, action: 'toggle_rescore' }),
      });
      const data = (await res.json()) as { ok: boolean; needs_rescore?: number };
      if (res.ok && typeof data.needs_rescore === 'number') {
        const nextVal = data.needs_rescore;
        setHotels((prev) =>
          prev.map((row) => (row.id === h.id ? { ...row, needs_rescore: nextVal } : row)),
        );
        setStats((prev) => {
          if (!prev) return prev;
          const delta = nextVal === 1 ? 1 : -1;
          return {
            ...prev,
            unrated: Math.max(0, prev.unrated + delta),
            verified: Math.max(0, prev.verified - delta),
          };
        });
      }
    } catch (err) {
      console.error('Failed to toggle rescore', err);
    } finally {
      setTogglingId(null);
    }
  }

  async function toggleClosed(h: RatingHotelRow) {
    try {
      const res = await fetch('/api/admin/ratings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hotelId: h.id, action: 'toggle_closed' }),
      });
      const data = (await res.json()) as { ok: boolean; is_closed?: number; closed_reason?: string | null };
      if (res.ok && typeof data.is_closed === 'number') {
        setHotels((prev) =>
          prev.map((row) =>
            row.id === h.id ? { ...row, is_closed: data.is_closed, closed_reason: data.closed_reason } : row,
          ),
        );
      }
    } catch (err) {
      console.error('Failed to toggle closed', err);
    }
  }

  async function toggleStatus(h: RatingHotelRow) {
    try {
      const res = await fetch('/api/admin/ratings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hotelId: h.id, action: 'toggle_status' }),
      });
      const data = (await res.json()) as { ok: boolean; status?: 'draft' | 'published' };
      if (res.ok && data.status) {
        setHotels((prev) =>
          prev.map((row) => (row.id === h.id ? { ...row, status: data.status } : row))
        );
        setStats((prev) => {
          if (!prev) return prev;
          const delta = data.status === 'draft' ? 1 : -1;
          return { ...prev, drafts: Math.max(0, (prev.drafts ?? 0) + delta) };
        });
      }
    } catch (err) {
      console.error('Failed to toggle publish status', err);
    }
  }

  function copyUnratedList() {
    const lines = hotels
      .filter((h) => h.needs_rescore === 1 || (!h.google_score && !h.tripadvisor_score && !h.tophotels_score))
      .map(
        (h) =>
          `${h.name} (${h.country}, ${h.city}, ${h.stars}★) - https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
            `${h.name} ${h.city}`,
          )}`,
      );
    if (lines.length > 0) {
      navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  }

  function getDraft(h: RatingHotelRow): RowDraft {
    return (
      drafts[h.id] || {
        tophotelsUrlOrId: h.tophotels_url || (h.tophotels_id && /^al\d+$/i.test(h.tophotels_id) ? h.tophotels_id : ''),
        tripadvisorScore: h.tripadvisor_score != null ? String((h.tripadvisor_score / 2).toFixed(1)) : '',
        tripadvisorReviews: h.tripadvisor_reviews ? String(h.tripadvisor_reviews) : '',
        tripadvisorUrl: h.tripadvisor_url || '',
        googleScore: h.google_score != null ? String((h.google_score / 2).toFixed(1)) : '',
        googleReviews: h.google_reviews ? String(h.google_reviews) : '',
        googleUrl: h.google_url || '',
      }
    );
  }

  function updateDraft(id: number, h: RatingHotelRow, patch: Partial<RowDraft>) {
    setDrafts((prev) => ({
      ...prev,
      [id]: { ...getDraft(h), ...patch },
    }));
  }

  async function saveHotel(h: RatingHotelRow) {
    const d = getDraft(h);
    setSavingId(h.id);
    setStatusMap((prev) => {
      const next = { ...prev };
      delete next[h.id];
      return next;
    });
    try {
      const res = await fetch('/api/admin/ratings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hotelId: h.id,
          tophotelsUrlOrId: d.tophotelsUrlOrId.trim() || undefined,
          tripadvisorScore: d.tripadvisorScore.trim() || undefined,
          tripadvisorReviews: d.tripadvisorReviews.trim() || undefined,
          tripadvisorUrl: d.tripadvisorUrl.trim() || undefined,
          googleScore: d.googleScore.trim() || undefined,
          googleReviews: d.googleReviews.trim() || undefined,
          googleUrl: d.googleUrl.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusMap((prev) => ({ ...prev, [h.id]: { ok: false, msg: data.error || 'Error' } }));
        return;
      }
      setHotels((prev) =>
        prev.map((row) =>
          row.id === h.id
            ? {
                ...row,
                tophotels_score: data.hotel.tophotels_score,
                tripadvisor_score: data.hotel.tripadvisor_score,
                google_score: data.hotel.google_score,
                overall_score: data.hotel.overall_score,
                total_reviews: data.hotel.total_reviews,
                tophotels_id: data.parsedTopHotels?.extId ?? row.tophotels_id,
                tophotels_url: data.hotel.tophotels_url ?? row.tophotels_url,
                tripadvisor_url: data.hotel.tripadvisor_url ?? row.tripadvisor_url,
                google_url: data.hotel.google_url ?? row.google_url,
                tophotels_reviews: data.hotel.tophotels_reviews ?? row.tophotels_reviews,
                tripadvisor_reviews: data.hotel.tripadvisor_reviews ?? row.tripadvisor_reviews,
                google_reviews: data.hotel.google_reviews ?? row.google_reviews,
              }
            : row,
        ),
      );
      setStatusMap((prev) => ({
        ...prev,
        [h.id]: data.parse_failed
          ? {
              ok: false,
              msg: `Сохранено (${data.hotel.overall_score.toFixed(1)}), но parse_failed: ${
                data.parse_errors?.map((e: { source: string; error: string }) => `${e.source}: ${e.error}`).join('; ') ||
                'ошибка авто-парсинга'
              }`,
            }
          : {
              ok: true,
              msg: `${t.saved} · ${data.hotel.overall_score.toFixed(1)}`,
            },
      }));
    } catch (err) {
      setStatusMap((prev) => ({
        ...prev,
        [h.id]: { ok: false, msg: err instanceof Error ? err.message : 'Error' },
      }));
    } finally {
      setSavingId(null);
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className={embeddedInAdmin ? 'text-[#0F1419]' : 'min-h-screen bg-[#F4F6F9] text-[#0F1419]'}>
      {!embeddedInAdmin && (
        <header className="sticky top-0 z-30 border-b border-white/10 bg-[#0F1419] text-white">
          <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3">
            <div className="flex items-center gap-3">
              <Link
                href="/"
                className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold hover:bg-white/20"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                {t.back}
              </Link>
              <span className="text-sm font-bold tracking-wider">AERO // ROUTE</span>
            </div>
            <div className="flex items-center gap-1 rounded-full bg-white/10 p-0.5 text-[11px] font-semibold">
              {(['ru', 'ro', 'en'] as Lang[]).map((code) => (
                <button
                  key={code}
                  onClick={() => setLang(code)}
                  className={`rounded-full px-2.5 py-1 uppercase transition-colors ${
                    lang === code ? 'bg-[#D96B27] text-white' : 'text-white/70 hover:text-white'
                  }`}
                >
                  {code}
                </button>
              ))}
            </div>
          </div>
        </header>
      )}

      <main className={embeddedInAdmin ? 'space-y-5' : 'mx-auto max-w-7xl px-4 py-6 space-y-5'}>
        {embeddedInAdmin && (
          <div className="flex items-center justify-end gap-1">
            <div className="inline-flex items-center gap-1 rounded-full bg-[#0F1419]/10 p-0.5 text-[11px] font-semibold">
              {(['ru', 'ro', 'en'] as Lang[]).map((code) => (
                <button
                  key={code}
                  onClick={() => setLang(code)}
                  className={`rounded-full px-2.5 py-1 uppercase transition-colors ${
                    lang === code ? 'bg-[#D96B27] text-white' : 'text-[#0F1419]/70 hover:text-[#0F1419]'
                  }`}
                >
                  {code}
                </button>
              ))}
            </div>
          </div>
        )}
        {/* Карточки общей статистики базы */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-2xl border border-[#0F1419]/10 bg-white p-4 shadow-xs">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#0F1419]/50">
              {t.statsTotal}
            </div>
            <div className="text-2xl font-black text-[#0F1419] mt-0.5">
              {stats?.total ?? total}
            </div>
          </div>
          <div className="rounded-2xl border border-emerald-500/20 bg-emerald-50/50 p-4 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-800">
                {t.statsVerified}
              </span>
              <span className="text-[11px] font-bold text-emerald-700 bg-emerald-100 rounded-full px-2 py-0.5">
                {stats && stats.total > 0 ? `${Math.round((stats.verified / stats.total) * 100)}%` : '79%'}
              </span>
            </div>
            <div className="text-2xl font-black text-emerald-900 mt-0.5">
              {stats?.verified ?? 511}
            </div>
          </div>
          <div className="rounded-2xl border border-amber-500/20 bg-amber-50/50 p-4 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-800">
                {t.statsUnrated}
              </span>
              <button
                type="button"
                onClick={copyUnratedList}
                className="text-[11px] font-semibold text-amber-800 bg-amber-200/60 hover:bg-amber-200 rounded-full px-2 py-0.5 transition-colors cursor-pointer"
              >
                {copied ? t.copied : t.copyUnrated}
              </button>
            </div>
            <div className="text-2xl font-black text-amber-900 mt-0.5">
              {stats?.unrated ?? 139}
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-[#0F1419]/10 bg-white p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h1 className="text-xl font-bold">{t.title}</h1>
              <p className="text-xs text-[#0F1419]/65 mt-1">{t.subtitle}</p>
            </div>
            <span className="text-xs font-semibold text-[#0F1419]/70 bg-[#F4F6F9] px-3 py-1.5 rounded-xl">
              {t.found} {total}
            </span>
          </div>

          {/* Фильтры в виде вкладок */}
          <div className="flex flex-wrap gap-2 pt-1 border-t border-[#0F1419]/5">
            <button
              type="button"
              onClick={() => {
                setFilterMode('unrated');
                setPage(0);
              }}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                filterMode === 'unrated'
                  ? 'bg-amber-500 text-white shadow-xs'
                  : 'bg-[#F4F6F9] text-[#0F1419]/80 hover:bg-amber-100/60 hover:text-amber-900'
              }`}
            >
              {t.filterUnrated} {stats ? `(${stats.unrated})` : ''}
            </button>
            <button
              type="button"
              onClick={() => {
                setFilterMode('missing_any');
                setPage(0);
              }}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                filterMode === 'missing_any'
                  ? 'bg-[#007A87] text-white shadow-xs'
                  : 'bg-[#F4F6F9] text-[#0F1419]/80 hover:bg-[#007A87]/10 hover:text-[#007A87]'
              }`}
            >
              {t.filterMissingAny}
            </button>
            <button
              type="button"
              onClick={() => {
                setFilterMode('verified');
                setPage(0);
              }}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                filterMode === 'verified'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'bg-[#F4F6F9] text-[#0F1419]/80 hover:bg-emerald-100/60 hover:text-emerald-900'
              }`}
            >
              {t.filterVerified} {stats ? `(${stats.verified})` : ''}
            </button>
            <button
              type="button"
              onClick={() => {
                setFilterMode('draft');
                setPage(0);
              }}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                filterMode === 'draft'
                  ? 'bg-slate-700 text-white shadow-xs'
                  : 'bg-[#F4F6F9] text-[#0F1419]/80 hover:bg-slate-200'
              }`}
            >
              {t.filterDrafts} {stats && typeof stats.drafts === 'number' ? `(${stats.drafts})` : ''}
            </button>
            <button
              type="button"
              onClick={() => {
                setFilterMode('all');
                setPage(0);
              }}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                filterMode === 'all'
                  ? 'bg-[#0F1419] text-white shadow-xs'
                  : 'bg-[#F4F6F9] text-[#0F1419]/80 hover:bg-[#0F1419]/10'
              }`}
            >
              {t.filterAll} {stats ? `(${stats.total})` : ''}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <select
              value={country}
              onChange={(e) => {
                setCountry(e.target.value);
                setPage(0);
              }}
              className="rounded-xl border border-[#0F1419]/15 bg-white px-3 py-2 text-xs font-medium outline-none focus:border-[#007A87]"
            >
              <option value="">{t.allCountries}</option>
              {countries.map((c) => (
                <option key={c} value={c}>
                  {translateCountry(c, lang)}
                </option>
              ))}
            </select>

            <div className="relative flex-1 min-w-[220px]">
              <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-[#0F1419]/40" />
              <input
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setPage(0);
                }}
                placeholder={t.searchPlaceholder}
                className="w-full rounded-xl border border-[#0F1419]/15 bg-white pl-8 pr-3 py-2 text-xs outline-none focus:border-[#007A87]"
              />
            </div>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-16 text-sm text-[#0F1419]/60 gap-2">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading...
          </div>
        ) : (
          <div className="space-y-3">
            {hotels.map((h) => {
              const d = getDraft(h);
              const st = statusMap[h.id];
              const isUnrated =
                h.needs_rescore === 1 ||
                (h.google_score == null && h.tripadvisor_score == null && h.tophotels_score == null);
              const cleanName = h.name
                .replace(/_[A-Z]{2,4}\b/g, '')
                .replace(/\(Adults Only\)/gi, '')
                .replace(/-(Grand )?Select-/gi, '')
                .replace(/\s+/g, ' ')
                .trim();
              const cleanQuery = `${cleanName} ${h.city}`.trim();
              const gSearch = h.google_url || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(cleanQuery)}`;
              const taSearch = h.tripadvisor_url || `https://www.google.com/search?q=${encodeURIComponent(`tripadvisor ${cleanQuery}`)}`;
              const thSearch = h.tophotels_url || `https://www.google.com/search?q=${encodeURIComponent(`tophotels ${cleanQuery}`)}`;

              return (
                <div
                  key={h.id}
                  className={`rounded-2xl border bg-white p-4 shadow-sm space-y-3 transition-colors ${
                    isUnrated ? 'border-amber-300/80 bg-amber-50/20' : 'border-[#0F1419]/10'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#0F1419]/10 pb-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-sm">{h.name}</span>
                      <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#D96B27]">
                        {h.stars}
                        <Star className="h-3 w-3 fill-[#D96B27]" />
                      </span>
                      <span className="rounded-md bg-[#0F1419]/5 px-2 py-0.5 text-[11px] font-medium">
                        {translateCountry(h.country, lang)}, {h.city}
                      </span>
                      <span className="rounded-md bg-[#D96B27]/10 px-2 py-0.5 text-[11px] font-bold text-[#D96B27]">
                        Overall: {h.overall_score.toFixed(1)}
                      </span>

                      {h.status === 'draft' && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-slate-400 bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-800">
                          {t.badgeDraft}
                        </span>
                      )}

                      {/* Метка статуса аудита или закрытия */}
                      {h.is_closed === 1 ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-400 bg-rose-100 px-2.5 py-0.5 text-[11px] font-bold text-rose-900 animate-pulse">
                          <span>🚫</span>
                          <span>{lang === 'ru' ? 'Закрыт навсегда' : lang === 'ro' ? 'Închis definitiv' : 'Permanently Closed'}</span>
                        </span>
                      ) : isUnrated ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400 bg-amber-100/80 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                          <span className="inline-block h-2 w-2 rounded-full bg-amber-500 animate-pulse" />
                          {t.badgeNeedsAudit}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                          <span className="inline-block h-2 w-2 rounded-full bg-emerald-500" />
                          {t.badgeVerified}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      {st && (
                        <span className={`text-[11px] font-semibold ${st.ok ? 'text-emerald-700' : 'text-rose-600'}`}>
                          {st.msg}
                        </span>
                      )}

                      {/* Публикация / скрытие в черновик */}
                      <button
                        type="button"
                        onClick={() => toggleStatus(h)}
                        className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                          h.status === 'draft'
                            ? 'border-emerald-400 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                            : 'border-[#0F1419]/15 bg-white text-[#0F1419]/70 hover:bg-[#0F1419]/5'
                        }`}
                      >
                        {h.status === 'draft' ? t.publishBtn : t.unpublishBtn}
                      </button>

                      {/* Кнопка закрытия / открытия отеля */}
                      <button
                        type="button"
                        onClick={() => toggleClosed(h)}
                        title={h.is_closed === 1 ? 'Снять пометку закрытого' : 'Пометить отель как закрытый'}
                        className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                          h.is_closed === 1
                            ? 'border-rose-400 bg-rose-100 text-rose-900 hover:bg-rose-200'
                            : 'border-[#0F1419]/15 bg-white text-[#0F1419]/70 hover:bg-[#0F1419]/5'
                        }`}
                      >
                        🚫 {h.is_closed === 1 ? (lang === 'ru' ? 'Закрыт' : 'Closed') : (lang === 'ru' ? 'Закрыть' : 'Close')}
                      </button>

                      {/* Быстрое переключение метки на перепроверку */}
                      <button
                        type="button"
                        onClick={() => toggleRescore(h)}
                        disabled={togglingId === h.id}
                        className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer disabled:opacity-50 ${
                          isUnrated
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                            : 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                        }`}
                      >
                        {togglingId === h.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : isUnrated ? (
                          <Check className="h-3.5 w-3.5" />
                        ) : (
                          <span>⚠️</span>
                        )}
                        {isUnrated ? t.unmarkAudit : t.markForAudit}
                      </button>

                      <button
                        onClick={() => saveHotel(h)}
                        disabled={savingId === h.id}
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#007A87] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#006470] disabled:opacity-50 cursor-pointer"
                      >
                        {savingId === h.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Check className="h-3.5 w-3.5" />
                        )}
                        {t.save}
                      </button>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full border-separate border-spacing-y-1.5 text-xs">
                      <tbody>
                        {/* TopHotels */}
                        <tr className="bg-[#F4F6F9]/70">
                          <td className="w-48 whitespace-nowrap rounded-l-xl py-2 pl-3 pr-2 font-bold">
                            TopHotels:{' '}
                            <span className="text-[#007A87]">
                              {h.tophotels_score != null ? h.tophotels_score.toFixed(1) : '—'}
                            </span>
                            {h.tophotels_reviews ? (
                              <span className="ml-1 font-normal text-[#0F1419]/60">({h.tophotels_reviews})</span>
                            ) : null}
                          </td>
                          <td className="w-24 whitespace-nowrap py-2 pr-2">
                            <a
                              href={thSearch}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 rounded-md bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0F1419]/80 shadow-xs hover:text-[#007A87]"
                            >
                              {h.tophotels_url ? 'Открыть' : 'Найти'} <ExternalLink className="h-3 w-3" />
                            </a>
                          </td>
                          <td className="py-2 pr-2">
                            <input
                              value={d.tophotelsUrlOrId}
                              onChange={(e) => updateDraft(h.id, h, { tophotelsUrlOrId: e.target.value })}
                              placeholder={t.thPlaceholder}
                              className="w-full min-w-[260px] rounded-lg border border-[#0F1419]/15 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-[#007A87]"
                            />
                          </td>
                          <td colSpan={2} className="w-48 whitespace-nowrap rounded-r-xl py-2 pl-1 pr-3 text-[11px] text-[#0F1419]/55">
                            {lang === 'ru'
                              ? 'Автопарсинг по ссылке / ID'
                              : lang === 'ro'
                                ? 'Extragere automată'
                                : 'Auto-parses URL / ID'}
                          </td>
                        </tr>

                        {/* TripAdvisor */}
                        <tr className="bg-[#F4F6F9]/70">
                          <td className="w-48 whitespace-nowrap rounded-l-xl py-2 pl-3 pr-2 font-bold">
                            TripAdvisor:{' '}
                            <span className="text-[#007A87]">
                              {h.tripadvisor_score != null ? h.tripadvisor_score.toFixed(1) : '—'}
                            </span>
                            {h.tripadvisor_reviews ? (
                              <span className="ml-1 font-normal text-[#0F1419]/60">({h.tripadvisor_reviews})</span>
                            ) : null}
                          </td>
                          <td className="w-24 whitespace-nowrap py-2 pr-2">
                            <a
                              href={taSearch}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 rounded-md bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0F1419]/80 shadow-xs hover:text-[#007A87]"
                            >
                              {h.tripadvisor_url ? 'Открыть' : 'Найти'} <ExternalLink className="h-3 w-3" />
                            </a>
                          </td>
                          <td className="py-2 pr-2">
                            <input
                              value={d.tripadvisorUrl}
                              onChange={(e) => updateDraft(h.id, h, { tripadvisorUrl: e.target.value })}
                              placeholder="https://www.tripadvisor.com/Hotel_Review-..."
                              className="w-full min-w-[260px] rounded-lg border border-[#0F1419]/15 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-[#007A87]"
                            />
                          </td>
                          <td className="w-24 py-2 pr-1.5">
                            <input
                              value={d.tripadvisorScore}
                              onChange={(e) => updateDraft(h.id, h, { tripadvisorScore: e.target.value })}
                              placeholder={t.score5}
                              className="w-full rounded-lg border border-[#0F1419]/15 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-[#007A87]"
                            />
                          </td>
                          <td className="w-24 rounded-r-xl py-2 pr-3">
                            <input
                              value={d.tripadvisorReviews}
                              onChange={(e) => updateDraft(h.id, h, { tripadvisorReviews: e.target.value })}
                              placeholder={t.reviews}
                              className="w-full rounded-lg border border-[#0F1419]/15 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-[#007A87]"
                            />
                          </td>
                        </tr>

                        {/* Google Maps */}
                        <tr className="bg-[#F4F6F9]/70">
                          <td className="w-48 whitespace-nowrap rounded-l-xl py-2 pl-3 pr-2 font-bold">
                            Google:{' '}
                            <span className="text-[#007A87]">
                              {h.google_score != null ? h.google_score.toFixed(1) : '—'}
                            </span>
                            {h.google_reviews ? (
                              <span className="ml-1 font-normal text-[#0F1419]/60">({h.google_reviews})</span>
                            ) : null}
                          </td>
                          <td className="w-24 whitespace-nowrap py-2 pr-2">
                            <a
                              href={gSearch}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 rounded-md bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0F1419]/80 shadow-xs hover:text-[#007A87]"
                            >
                              {h.google_url ? 'Открыть' : 'Найти'} <ExternalLink className="h-3 w-3" />
                            </a>
                          </td>
                          <td className="py-2 pr-2">
                            <input
                              value={d.googleUrl}
                              onChange={(e) => updateDraft(h.id, h, { googleUrl: e.target.value })}
                              placeholder="https://www.google.com/maps/place/..."
                              className="w-full min-w-[260px] rounded-lg border border-[#0F1419]/15 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-[#007A87]"
                            />
                          </td>
                          <td className="w-24 py-2 pr-1.5">
                            <input
                              value={d.googleScore}
                              onChange={(e) => updateDraft(h.id, h, { googleScore: e.target.value })}
                              placeholder={t.score5}
                              className="w-full rounded-lg border border-[#0F1419]/15 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-[#007A87]"
                            />
                          </td>
                          <td className="w-24 rounded-r-xl py-2 pr-3">
                            <input
                              value={d.googleReviews}
                              onChange={(e) => updateDraft(h.id, h, { googleReviews: e.target.value })}
                              placeholder={t.reviews}
                              className="w-full rounded-lg border border-[#0F1419]/15 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-[#007A87]"
                            />
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {totalPages > 1 && (
          <div className="flex items-center justify-center gap-3 pt-2">
            <button
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              disabled={page === 0}
              className="rounded-full border border-[#0F1419]/15 bg-white px-4 py-1.5 text-xs font-semibold disabled:opacity-40"
            >
              {t.prev}
            </button>
            <span className="text-xs font-semibold">
              {page + 1} / {totalPages}
            </span>
            <button
              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
              disabled={page >= totalPages - 1}
              className="rounded-full border border-[#0F1419]/15 bg-white px-4 py-1.5 text-xs font-semibold disabled:opacity-40"
            >
              {t.next}
            </button>
          </div>
        )}
      </main>
    </div>
  );
}


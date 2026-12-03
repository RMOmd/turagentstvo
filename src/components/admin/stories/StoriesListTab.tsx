'use client';

import React, { useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Edit3,
  Film,
  Image as ImageIcon,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { STORY_CONTENT_TYPES, STORY_STATUSES } from '@/lib/story-media-client';
import type { HighlightRecord, StoryContentType, StoryItemRecord, StoryMediaType, StoryStatus } from '@/types/stories';

interface Props {
  stories: StoryItemRecord[];
  highlights: HighlightRecord[];
  canPublish: boolean;
  canDelete: boolean;
  onCreate: () => void;
  onEdit: (story: StoryItemRecord) => void;
  onRefresh: () => Promise<void>;
}

export default function StoriesListTab({
  stories,
  highlights,
  canPublish,
  canDelete,
  onCreate,
  onEdit,
  onRefresh,
}: Props) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StoryStatus | 'all'>('all');
  const [mediaFilter, setMediaFilter] = useState<StoryMediaType | 'all'>('all');
  const [typeFilter, setTypeFilter] = useState<StoryContentType | 'all'>('all');
  const [hlFilter, setHlFilter] = useState<number | 'all'>('all');
  const [feedOnly, setFeedOnly] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const hlMap = new Map(highlights.map((h) => [h.id, h]));

  const filtered = stories.filter((s) => {
    if (statusFilter !== 'all' && s.status !== statusFilter) return false;
    if (mediaFilter !== 'all' && s.media_type !== mediaFilter) return false;
    if (typeFilter !== 'all' && s.content_type !== typeFilter) return false;
    if (hlFilter !== 'all' && !s.highlight_ids.includes(hlFilter)) return false;
    if (feedOnly && s.show_in_active_feed !== 1) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        s.title.ru.toLowerCase().includes(q) ||
        s.internal_name.toLowerCase().includes(q) ||
        s.slug.toLowerCase().includes(q) ||
        (s.resort_city || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  async function quickStatus(story: StoryItemRecord, nextStatus: StoryStatus) {
    setBusyId(story.id);
    setError(null);
    try {
      const res = await fetch(`/api/admin/stories/items/${story.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error || 'Ошибка смены статуса');
        return;
      }
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(story: StoryItemRecord) {
    if (!confirm(`Удалить Story «${story.title.ru}» навсегда?`)) return;
    setBusyId(story.id);
    setError(null);
    try {
      const res = await fetch(`/api/admin/stories/items/${story.id}`, { method: 'DELETE' });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error || 'Ошибка удаления');
        return;
      }
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-4">
      {/* Фильтры */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-white border border-[#0F1419]/10 p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-[#0F1419]/40 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Поиск Story..."
              className="rounded-full border border-[#0F1419]/15 pl-8 pr-3.5 py-1.5 text-xs outline-none focus:border-[#007A87]"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as StoryStatus | 'all')}
            className="rounded-full border border-[#0F1419]/15 px-3 py-1.5 text-xs bg-white"
          >
            <option value="all">Все статусы</option>
            {STORY_STATUSES.map((s) => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </select>

          <select
            value={mediaFilter}
            onChange={(e) => setMediaFilter(e.target.value as StoryMediaType | 'all')}
            className="rounded-full border border-[#0F1419]/15 px-3 py-1.5 text-xs bg-white"
          >
            <option value="all">Фото и видео</option>
            <option value="image">Только фото</option>
            <option value="video">Только MP4</option>
          </select>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as StoryContentType | 'all')}
            className="rounded-full border border-[#0F1419]/15 px-3 py-1.5 text-xs bg-white"
          >
            <option value="all">Все типы</option>
            {STORY_CONTENT_TYPES.map((t) => (
              <option key={t.value} value={t.value}>{t.label}</option>
            ))}
          </select>

          <select
            value={hlFilter}
            onChange={(e) => setHlFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))}
            className="rounded-full border border-[#0F1419]/15 px-3 py-1.5 text-xs bg-white"
          >
            <option value="all">Любой Highlight</option>
            {highlights.map((h) => (
              <option key={h.id} value={h.id}>{h.title.ru}</option>
            ))}
          </select>

          <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F1419]/80 px-2 cursor-pointer">
            <input type="checkbox" checked={feedOnly} onChange={(e) => setFeedOnly(e.target.checked)} className="accent-[#007A87]" />
            В активной ленте
          </label>
        </div>

        <button
          type="button"
          onClick={onCreate}
          className="inline-flex items-center gap-1.5 rounded-full bg-[#0F1419] px-4 py-2 text-xs font-semibold text-white hover:bg-[#007A87]"
        >
          <Plus className="h-3.5 w-3.5" />
          Создать Story
        </button>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">{error}</div>
      )}

      {filtered.length === 0 ? (
        <div className="rounded-3xl bg-white border border-[#0F1419]/10 p-10 text-center text-xs text-[#0F1419]/55">
          По выбранным фильтрам Stories не найдено.
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((s) => {
            const stMeta = STORY_STATUSES.find((x) => x.value === s.status) ?? STORY_STATUSES[0];
            return (
              <div key={s.id} className="rounded-3xl bg-white border border-[#0F1419]/10 overflow-hidden shadow-sm flex flex-col">
                <div className="relative h-44 bg-[#0F1419]/90">
                  {s.media_type === 'video' ? (
                    s.poster_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={s.poster_url} alt={s.title.ru} className="h-full w-full object-cover" />
                    ) : (
                      <video src={s.media_url} muted playsInline preload="metadata" className="h-full w-full object-cover" />
                    )
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={s.media_url} alt={s.title.ru} className="h-full w-full object-cover" />
                  )}

                  <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/30" />

                  <div className="absolute top-2.5 left-2.5 flex flex-wrap gap-1.5">
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${stMeta.badgeClass}`}>
                      {stMeta.label}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-black/70 px-2 py-0.5 text-[10px] font-semibold text-white">
                      {s.media_type === 'video' ? <Film className="h-3 w-3 text-[#D96B27]" /> : <ImageIcon className="h-3 w-3 text-[#007A87]" />}
                      {s.media_type === 'video' ? 'MP4' : 'Фото'}
                    </span>
                    {s.show_in_active_feed === 1 && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#D96B27] px-2 py-0.5 text-[10px] font-semibold text-white">
                        <Sparkles className="h-2.5 w-2.5" />
                        Лента
                      </span>
                    )}
                  </div>

                  <div className="absolute bottom-2.5 left-3 right-3 text-white">
                    <p className="text-sm font-bold leading-snug line-clamp-1">{s.title.ru}</p>
                    <p className="text-[11px] text-white/75 truncate">
                      {s.internal_name} {s.offer_price ? `· от ${s.offer_price} ${s.offer_currency}` : ''}
                    </p>
                  </div>
                </div>

                <div className="p-3.5 flex-1 flex flex-col justify-between gap-3 text-xs">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap gap-1">
                      {s.highlight_ids.length === 0 ? (
                        <span className="rounded-full bg-[#0F1419]/5 px-2 py-0.5 text-[10px] text-[#0F1419]/55">
                          Самостоятельная Story (без Highlight)
                        </span>
                      ) : (
                        s.highlight_ids.map((hid) => (
                          <span key={hid} className="rounded-full bg-[#007A87]/10 px-2 py-0.5 text-[10px] font-semibold text-[#007A87]">
                            {hlMap.get(hid)?.title.ru ?? `Highlight #${hid}`}
                          </span>
                        ))
                      )}
                    </div>
                    {(s.active_from || s.active_until) && (
                      <p className="text-[10px] font-mono text-[#0F1419]/50">
                        Лента: {s.active_from?.slice(0, 10) || '∞'} → {s.active_until?.slice(0, 10) || 'бессрочно'}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-1.5 border-t border-[#0F1419]/10 pt-2.5">
                    <button
                      type="button"
                      onClick={() => onEdit(s)}
                      className="inline-flex items-center gap-1 rounded-full border border-[#0F1419]/15 px-3 py-1 text-[11px] font-semibold text-[#0F1419] hover:border-[#007A87]"
                    >
                      <Edit3 className="h-3 w-3" />
                      Редактировать
                    </button>

                    <div className="flex items-center gap-1">
                      {canPublish && s.status !== 'published' && (
                        <button
                          type="button"
                          disabled={busyId === s.id}
                          onClick={() => quickStatus(s, 'published')}
                          title="Опубликовать"
                          className="rounded-lg border border-emerald-200 p-1.5 text-emerald-700 hover:bg-emerald-50"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {canPublish && s.status !== 'archived' && (
                        <button
                          type="button"
                          disabled={busyId === s.id}
                          onClick={() => quickStatus(s, 'archived')}
                          title="В архив"
                          className="rounded-lg border border-amber-200 p-1.5 text-amber-700 hover:bg-amber-50"
                        >
                          <Archive className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          disabled={busyId === s.id}
                          onClick={() => handleDelete(s)}
                          title="Удалить навсегда"
                          className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

'use client';

import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Edit3,
  FolderOpen,
  Link2,
  Loader2,
  Plus,
  Trash2,
  Unlink,
  Upload,
} from 'lucide-react';
import { FOLDER_STATUSES, uploadStoryMediaFile } from '@/lib/story-media-client';
import type { LocalizedTextMap, StoryRingAccent } from '@/types/admin';
import type { HighlightRecord, HighlightStatus, StoryItemRecord } from '@/types/stories';
import type { CountryInfo } from '@/types/travel';

interface Props {
  highlights: HighlightRecord[];
  stories: StoryItemRecord[];
  countries: CountryInfo[];
  canPublish: boolean;
  canDelete: boolean;
  externalCreateTrigger?: number;
  onRefresh: () => Promise<void>;
}

interface HighlightDraft {
  id?: number;
  slug: string;
  title: LocalizedTextMap;
  description: LocalizedTextMap;
  cover_url: string;
  cover_media_id: number | null;
  accent: StoryRingAccent;
  status: HighlightStatus;
  sort_order: number;
  filter_country: string;
}

function emptyDraft(nextOrder = 60): HighlightDraft {
  return {
    slug: '',
    title: { ru: '', ro: '', en: '' },
    description: { ru: '', ro: '', en: '' },
    cover_url: '',
    cover_media_id: null,
    accent: 'teal',
    status: 'published',
    sort_order: nextOrder,
    filter_country: '',
  };
}

export default function HighlightsTab({
  highlights,
  stories,
  countries,
  canPublish,
  canDelete,
  onRefresh,
}: Props) {
  const [editing, setEditing] = useState<HighlightDraft | null>(null);
  const [managingHlId, setManagingHlId] = useState<number | null>(null);
  const [addStoryId, setAddStoryId] = useState<number | ''>('');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const storyMap = new Map(stories.map((s) => [s.id, s]));
  const managingHighlight = managingHlId ? highlights.find((h) => h.id === managingHlId) ?? null : null;

  function openEdit(h?: HighlightRecord) {
    setError(null);
    if (!h) {
      setEditing(emptyDraft((highlights.length + 1) * 10));
      return;
    }
    setEditing({
      id: h.id,
      slug: h.slug,
      title: { ...h.title },
      description: { ...h.description },
      cover_url: h.cover_url,
      cover_media_id: h.cover_media_id,
      accent: h.accent,
      status: h.status,
      sort_order: h.sort_order,
      filter_country: h.filter.country || '',
    });
  }

  async function handleUploadCover(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !editing) return;
    setUploading(true);
    setError(null);
    try {
      const up = await uploadStoryMediaFile(file);
      setEditing({ ...editing, cover_url: up.url, cover_media_id: up.media.id });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка загрузки обложки');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  async function handleSave() {
    if (!editing) return;
    setError(null);
    if (!editing.title.ru.trim()) {
      setError('Укажите название подборки на русском (RU).');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        slug: editing.slug || undefined,
        title: editing.title,
        description: editing.description,
        cover_url: editing.cover_url,
        cover_media_id: editing.cover_media_id,
        accent: editing.accent,
        status: canPublish ? editing.status : 'draft',
        sort_order: editing.sort_order,
        filter: editing.filter_country ? { country: editing.filter_country } : {},
      };
      const url = editing.id ? `/api/admin/stories/highlights/${editing.id}` : '/api/admin/stories/highlights';
      const method = editing.id ? 'PATCH' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error || 'Не удалось сохранить подборку');
        return;
      }
      setEditing(null);
      await onRefresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleMove(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= highlights.length) return;
    const ids = highlights.map((h) => h.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(target, 0, moved);
    await fetch('/api/admin/stories/highlights', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderedIds: ids }),
    });
    await onRefresh();
  }

  async function handleDelete(h: HighlightRecord) {
    if (!confirm(`Удалить Highlight «${h.title.ru}»? Входящие Stories НЕ будут удалены.`)) return;
    const res = await fetch(`/api/admin/stories/highlights/${h.id}`, { method: 'DELETE' });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(data.error || 'Не удалось удалить Highlight');
      return;
    }
    if (managingHlId === h.id) setManagingHlId(null);
    await onRefresh();
  }

  async function handleAttachStory(highlightId: number) {
    if (!addStoryId) return;
    await fetch(`/api/admin/stories/highlights/${highlightId}/stories`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ storyId: Number(addStoryId) }),
    });
    setAddStoryId('');
    await onRefresh();
  }

  async function handleDetachStory(highlightId: number, storyId: number) {
    await fetch(`/api/admin/stories/highlights/${highlightId}/stories?storyId=${storyId}`, {
      method: 'DELETE',
    });
    await onRefresh();
  }

  async function handleReorderChildStory(highlightId: number, currentIds: number[], idx: number, delta: -1 | 1) {
    const target = idx + delta;
    if (target < 0 || target >= currentIds.length) return;
    const next = [...currentIds];
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved);
    await fetch(`/api/admin/stories/highlights/${highlightId}/stories`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderedStoryIds: next }),
    });
    await onRefresh();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-white border border-[#0F1419]/10 p-4 shadow-sm">
        <div>
          <h2 className="text-sm font-bold text-[#0F1419]">Постоянные тематические подборки (Highlights)</h2>
          <p className="text-xs text-[#0F1419]/60">
            Удаление Highlight или отвязка Story от папки не удаляют сами публикации Stories.
          </p>
        </div>
        <button
          type="button"
          onClick={() => openEdit()}
          className="inline-flex items-center gap-1.5 rounded-full bg-[#0F1419] px-4 py-2 text-xs font-semibold text-white hover:bg-[#007A87] transition-colors"
        >
          <Plus className="h-3.5 w-3.5" />
          Создать Highlight
        </button>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">{error}</div>
      )}

      {editing && (
        <div className="rounded-3xl bg-white border-2 border-[#007A87]/30 p-5 shadow-md space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#0F1419]">
              {editing.id ? `Редактирование: ${editing.title.ru}` : 'Новый Highlight'}
            </h3>
            <button type="button" onClick={() => setEditing(null)} className="text-xs font-semibold text-[#0F1419]/55 hover:text-[#0F1419]">
              Отмена
            </button>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            {(['ru', 'ro', 'en'] as const).map((lang) => (
              <div key={lang} className="space-y-2">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#0F1419]/60">
                  Название ({lang.toUpperCase()})
                </label>
                <input
                  type="text"
                  value={editing.title[lang]}
                  onChange={(e) => setEditing({ ...editing, title: { ...editing.title, [lang]: e.target.value } })}
                  placeholder={lang === 'ru' ? 'Напр. Турция 2026' : ''}
                  className="w-full rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs outline-none focus:border-[#007A87]"
                />
                <input
                  type="text"
                  value={editing.description[lang]}
                  onChange={(e) => setEditing({ ...editing, description: { ...editing.description, [lang]: e.target.value } })}
                  placeholder={`Описание (${lang.toUpperCase()})`}
                  className="w-full rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs outline-none focus:border-[#007A87]"
                />
              </div>
            ))}
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#0F1419]/60 mb-1">
                Обложка (URL или файл)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={editing.cover_url}
                  onChange={(e) => setEditing({ ...editing, cover_url: e.target.value, cover_media_id: null })}
                  placeholder="https://... или /uploads/..."
                  className="flex-1 rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs outline-none focus:border-[#007A87]"
                />
                <label className="inline-flex items-center gap-1 rounded-xl bg-[#007A87]/10 px-3 py-2 text-xs font-semibold text-[#007A87] cursor-pointer hover:bg-[#007A87] hover:text-white">
                  {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
                  Фото
                  <input type="file" accept="image/*" className="hidden" onChange={handleUploadCover} />
                </label>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#0F1419]/60 mb-1">Цвет рамки</label>
              <select
                value={editing.accent}
                onChange={(e) => setEditing({ ...editing, accent: e.target.value as StoryRingAccent })}
                className="w-full rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs bg-white"
              >
                <option value="teal">Бирюзовый (Teal)</option>
                <option value="amber">Оранжевый (Hot Amber)</option>
                <option value="dark">Графит (Dark)</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#0F1419]/60 mb-1">Статус</label>
              <select
                value={editing.status}
                disabled={!canPublish}
                onChange={(e) => setEditing({ ...editing, status: e.target.value as HighlightStatus })}
                className="w-full rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs bg-white disabled:opacity-50"
              >
                {FOLDER_STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>{s.label}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#0F1419]/60 mb-1">Быстрая страна</label>
              <select
                value={editing.filter_country}
                onChange={(e) => setEditing({ ...editing, filter_country: e.target.value })}
                className="w-full rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs bg-white"
              >
                <option value="">Без фильтра страны</option>
                {countries.map((c) => (
                  <option key={c.code} value={c.name}>{c.name} ({c.code})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#0F1419]/60 mb-1">Порядок (меньше — левее)</label>
              <input
                type="number"
                value={editing.sort_order}
                onChange={(e) => setEditing({ ...editing, sort_order: Number(e.target.value) })}
                className="w-full rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs"
              />
            </div>
            <div className="flex items-end justify-end">
              <button
                type="button"
                disabled={saving}
                onClick={handleSave}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#0F1419] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#007A87] disabled:opacity-50"
              >
                {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                Сохранить Highlight
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {highlights.map((h, idx) => {
          const stMeta = FOLDER_STATUSES.find((s) => s.value === h.status) ?? FOLDER_STATUSES[0];
          const ringColor =
            h.accent === 'amber' ? 'border-[#D96B27]' : h.accent === 'dark' ? 'border-[#0F1419]' : 'border-[#007A87]';
          return (
            <div key={h.id} className="rounded-3xl bg-white border border-[#0F1419]/10 p-4 shadow-sm flex flex-col justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className={`h-14 w-14 rounded-full p-0.5 border-2 ${ringColor} shrink-0 overflow-hidden bg-[#0F1419]/5`}>
                  {h.cover_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={h.cover_url} alt={h.title.ru} className="h-full w-full rounded-full object-cover" />
                  ) : (
                    <div className="h-full w-full flex items-center justify-center text-[#0F1419]/30">
                      <FolderOpen className="h-5 w-5" />
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${stMeta.badgeClass}`}>
                      {stMeta.label}
                    </span>
                    <span className="font-mono text-[10px] text-[#0F1419]/45">#{h.sort_order}</span>
                  </div>
                  <h3 className="mt-1 text-sm font-bold text-[#0F1419] truncate">{h.title.ru}</h3>
                  <p className="text-[11px] text-[#0F1419]/55">Stories в папке: {h.stories_count}</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-[#0F1419]/10 pt-2.5">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => handleMove(idx, -1)}
                    className="rounded-lg border border-[#0F1419]/15 p-1.5 text-[#0F1419]/70 hover:bg-[#0F1419]/5 disabled:opacity-30"
                    title="Левее / выше"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === highlights.length - 1}
                    onClick={() => handleMove(idx, 1)}
                    className="rounded-lg border border-[#0F1419]/15 p-1.5 text-[#0F1419]/70 hover:bg-[#0F1419]/5 disabled:opacity-30"
                    title="Правее / ниже"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setManagingHlId(managingHlId === h.id ? null : h.id)}
                    className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-semibold border ${
                      managingHlId === h.id
                        ? 'bg-[#007A87] text-white border-[#007A87]'
                        : 'border-[#0F1419]/15 text-[#0F1419] hover:border-[#007A87]'
                    }`}
                  >
                    <Link2 className="h-3 w-3" />
                    Состав ({h.stories_count})
                  </button>
                  <button
                    type="button"
                    onClick={() => openEdit(h)}
                    className="rounded-lg border border-[#0F1419]/15 p-1.5 text-[#0F1419]/70 hover:border-[#007A87]"
                    title="Редактировать"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => handleDelete(h)}
                      className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50"
                      title="Удалить Highlight"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {managingHighlight && (
        <div className="rounded-3xl bg-white border border-[#007A87]/35 p-5 shadow-md space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-[#0F1419]">
                Состав Highlight: «{managingHighlight.title.ru}»
              </h3>
              <p className="text-xs text-[#0F1419]/55">
                Добавляйте, сортируйте или отвязывайте Stories (оригинал Story остаётся в системе).
              </p>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={addStoryId}
                onChange={(e) => setAddStoryId(e.target.value ? Number(e.target.value) : '')}
                className="rounded-full border border-[#0F1419]/15 px-3 py-1.5 text-xs bg-white max-w-xs"
              >
                <option value="">+ Привязать существующую Story...</option>
                {stories
                  .filter((s) => !managingHighlight.story_ids.includes(s.id))
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      #{s.id} {s.internal_name || s.title.ru} ({s.status})
                    </option>
                  ))}
              </select>
              <button
                type="button"
                disabled={!addStoryId}
                onClick={() => handleAttachStory(managingHighlight.id)}
                className="rounded-full bg-[#007A87] px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
              >
                Добавить
              </button>
            </div>
          </div>

          {managingHighlight.story_ids.length === 0 ? (
            <p className="text-xs text-[#0F1419]/55 py-4 text-center">
              В этой папке пока нет ни одной Story — на сайте она скрыта до добавления хотя бы одной опубликованной Story.
            </p>
          ) : (
            <div className="divide-y divide-[#0F1419]/10">
              {managingHighlight.story_ids.map((sid, idx) => {
                const st = storyMap.get(sid);
                return (
                  <div key={sid} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="font-mono text-[11px] text-[#0F1419]/45 w-5">{idx + 1}.</span>
                      {st?.media_url && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={st.poster_url || st.media_url}
                          alt={st.title.ru}
                          className="h-9 w-9 rounded-lg object-cover bg-[#0F1419]/10 shrink-0"
                        />
                      )}
                      <div className="min-w-0">
                        <p className="font-semibold text-[#0F1419] truncate">{st ? st.title.ru : `Story #${sid}`}</p>
                        <p className="text-[11px] text-[#0F1419]/55">
                          {st?.media_type === 'video' ? 'MP4' : 'Фото'} · статус: {st?.status}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleReorderChildStory(managingHighlight.id, managingHighlight.story_ids, idx, -1)}
                        className="rounded-lg border border-[#0F1419]/15 p-1 disabled:opacity-30"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === managingHighlight.story_ids.length - 1}
                        onClick={() => handleReorderChildStory(managingHighlight.id, managingHighlight.story_ids, idx, 1)}
                        className="rounded-lg border border-[#0F1419]/15 p-1 disabled:opacity-30"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDetachStory(managingHighlight.id, sid)}
                        title="Отвязать из Highlight (Story не удаляется)"
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-200 px-2 py-1 text-[11px] font-semibold text-amber-700 hover:bg-amber-50"
                      >
                        <Unlink className="h-3 w-3" />
                        Отвязать
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

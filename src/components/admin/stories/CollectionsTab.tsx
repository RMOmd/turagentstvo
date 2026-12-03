'use client';

import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Edit3,
  Layers,
  Link2,
  Loader2,
  Plus,
  Trash2,
  Unlink,
  Upload,
} from 'lucide-react';
import { FOLDER_STATUSES, uploadStoryMediaFile } from '@/lib/story-media-client';
import type { LocalizedTextMap } from '@/types/admin';
import type { CollectionRecord, CollectionStatus, StoryItemRecord } from '@/types/stories';

interface Props {
  collections: CollectionRecord[];
  stories: StoryItemRecord[];
  canManage: boolean;
  canPublish: boolean;
  canDelete: boolean;
  onRefresh: () => Promise<void>;
}

interface CollectionDraft {
  id?: number;
  slug: string;
  title: LocalizedTextMap;
  description: LocalizedTextMap;
  cover_url: string;
  cover_media_id: number | null;
  status: CollectionStatus;
  sort_order: number;
  published_at: string;
  expires_at: string;
}

function emptyDraft(nextOrder = 10): CollectionDraft {
  return {
    slug: '',
    title: { ru: '', ro: '', en: '' },
    description: { ru: '', ro: '', en: '' },
    cover_url: '',
    cover_media_id: null,
    status: 'draft',
    sort_order: nextOrder,
    published_at: '',
    expires_at: '',
  };
}

export default function CollectionsTab({
  collections,
  stories,
  canManage,
  canPublish,
  canDelete,
  onRefresh,
}: Props) {
  const [editing, setEditing] = useState<CollectionDraft | null>(null);
  const [managingId, setManagingId] = useState<number | null>(null);
  const [addStoryId, setAddStoryId] = useState<number | ''>('');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const storyMap = new Map(stories.map((s) => [s.id, s]));
  const managingCol = managingId ? collections.find((c) => c.id === managingId) ?? null : null;

  function openEdit(c?: CollectionRecord) {
    setError(null);
    if (!c) {
      setEditing(emptyDraft((collections.length + 1) * 10));
      return;
    }
    setEditing({
      id: c.id,
      slug: c.slug,
      title: { ...c.title },
      description: { ...c.description },
      cover_url: c.cover_url,
      cover_media_id: c.cover_media_id,
      status: c.status,
      sort_order: c.sort_order,
      published_at: c.published_at || '',
      expires_at: c.expires_at || '',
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
      setError(err instanceof Error ? err.message : 'Ошибка загрузки');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  async function handleSave() {
    if (!editing) return;
    setError(null);
    if (!editing.title.ru.trim()) {
      setError('Укажите название коллекции на русском (RU).');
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
        status: canPublish ? editing.status : 'draft',
        sort_order: editing.sort_order,
        published_at: editing.published_at || null,
        expires_at: editing.expires_at || null,
      };
      const url = editing.id ? `/api/admin/stories/collections/${editing.id}` : '/api/admin/stories/collections';
      const method = editing.id ? 'PATCH' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error || 'Не удалось сохранить серию');
        return;
      }
      setEditing(null);
      await onRefresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(c: CollectionRecord) {
    if (!confirm(`Удалить коллекцию «${c.title.ru}»? Связанные Stories НЕ удалятся.`)) return;
    const res = await fetch(`/api/admin/stories/collections/${c.id}`, { method: 'DELETE' });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(data.error || 'Ошибка удаления');
      return;
    }
    if (managingId === c.id) setManagingId(null);
    await onRefresh();
  }

  async function handleAttachStory(collectionId: number) {
    if (!addStoryId) return;
    await fetch(`/api/admin/stories/collections/${collectionId}/stories`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ storyId: Number(addStoryId) }),
    });
    setAddStoryId('');
    await onRefresh();
  }

  async function handleDetachStory(collectionId: number, storyId: number) {
    await fetch(`/api/admin/stories/collections/${collectionId}/stories?storyId=${storyId}`, {
      method: 'DELETE',
    });
    await onRefresh();
  }

  async function handleReorder(collectionId: number, ids: number[], idx: number, delta: -1 | 1) {
    const target = idx + delta;
    if (target < 0 || target >= ids.length) return;
    const next = [...ids];
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved);
    await fetch(`/api/admin/stories/collections/${collectionId}/stories`, {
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
          <h2 className="text-sm font-bold text-[#0F1419]">Тематические серии историй (Collections)</h2>
          <p className="text-xs text-[#0F1419]/60">
            Последовательные сюжетные подборки (например, «Неделя в Турции»: пляжи → отели → цены → оффер).
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={() => openEdit()}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#0F1419] px-4 py-2 text-xs font-semibold text-white hover:bg-[#007A87]"
          >
            <Plus className="h-3.5 w-3.5" />
            Создать Collection
          </button>
        )}
      </div>

      {!canManage && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800">
          В настройках модуля редактору отключено управление сериями (Collections). Доступен только просмотр.
        </div>
      )}

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">{error}</div>
      )}

      {editing && canManage && (
        <div className="rounded-3xl bg-white border-2 border-[#007A87]/30 p-5 shadow-md space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#0F1419]">
              {editing.id ? `Редактирование: ${editing.title.ru}` : 'Новая серия (Collection)'}
            </h3>
            <button type="button" onClick={() => setEditing(null)} className="text-xs font-semibold text-[#0F1419]/55">
              Отмена
            </button>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            {(['ru', 'ro', 'en'] as const).map((lang) => (
              <div key={lang} className="space-y-2">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#0F1419]/60">
                  Заголовок ({lang.toUpperCase()})
                </label>
                <input
                  type="text"
                  value={editing.title[lang]}
                  onChange={(e) => setEditing({ ...editing, title: { ...editing.title, [lang]: e.target.value } })}
                  placeholder={lang === 'ru' ? 'Неделя в Турции' : ''}
                  className="w-full rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  value={editing.description[lang]}
                  onChange={(e) => setEditing({ ...editing, description: { ...editing.description, [lang]: e.target.value } })}
                  placeholder={`Описание (${lang.toUpperCase()})`}
                  className="w-full rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs"
                />
              </div>
            ))}
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#0F1419]/60 mb-1">Обложка</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={editing.cover_url}
                  onChange={(e) => setEditing({ ...editing, cover_url: e.target.value, cover_media_id: null })}
                  placeholder="https://... или /uploads/..."
                  className="flex-1 rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs"
                />
                <label className="inline-flex items-center gap-1 rounded-xl bg-[#007A87]/10 px-3 py-2 text-xs font-semibold text-[#007A87] cursor-pointer">
                  {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
                  Фото
                  <input type="file" accept="image/*" className="hidden" onChange={handleUploadCover} />
                </label>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#0F1419]/60 mb-1">Статус</label>
              <select
                value={editing.status}
                disabled={!canPublish}
                onChange={(e) => setEditing({ ...editing, status: e.target.value as CollectionStatus })}
                className="w-full rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs bg-white disabled:opacity-50"
              >
                {FOLDER_STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>{s.label}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#0F1419]/60 mb-1">Порядок</label>
              <input
                type="number"
                value={editing.sort_order}
                onChange={(e) => setEditing({ ...editing, sort_order: Number(e.target.value) })}
                className="w-full rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#0F1419]/60 mb-1">Старт показа</label>
              <input
                type="date"
                value={editing.published_at.slice(0, 10)}
                onChange={(e) => setEditing({ ...editing, published_at: e.target.value })}
                className="w-full rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#0F1419]/60 mb-1">Окончание</label>
              <input
                type="date"
                value={editing.expires_at.slice(0, 10)}
                onChange={(e) => setEditing({ ...editing, expires_at: e.target.value })}
                className="w-full rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs"
              />
            </div>
            <div className="flex items-end justify-end">
              <button
                type="button"
                disabled={saving}
                onClick={handleSave}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#0F1419] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#007A87]"
              >
                {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                Сохранить серию
              </button>
            </div>
          </div>
        </div>
      )}

      {collections.length === 0 ? (
        <div className="rounded-3xl bg-white border border-[#0F1419]/10 p-10 text-center space-y-2">
          <Layers className="h-8 w-8 text-[#007A87] mx-auto" />
          <p className="text-sm font-bold text-[#0F1419]">Серий пока нет</p>
          <p className="text-xs text-[#0F1419]/60">
            Создайте первую последовательную серию Stories (например, «Неделя в Турции»).
          </p>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {collections.map((c) => {
            const stMeta = FOLDER_STATUSES.find((s) => s.value === c.status) ?? FOLDER_STATUSES[0];
            return (
              <div key={c.id} className="rounded-3xl bg-white border border-[#0F1419]/10 p-4 shadow-sm flex flex-col justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="h-14 w-12 rounded-xl overflow-hidden bg-[#0F1419]/10 shrink-0">
                    {c.cover_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={c.cover_url} alt={c.title.ru} className="h-full w-full object-cover" />
                    ) : (
                      <div className="h-full w-full flex items-center justify-center text-[#0F1419]/30">
                        <Layers className="h-5 w-5" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <span className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold ${stMeta.badgeClass}`}>
                      {stMeta.label}
                    </span>
                    <h3 className="mt-1 text-sm font-bold text-[#0F1419] truncate">{c.title.ru}</h3>
                    <p className="text-[11px] text-[#0F1419]/55">Шагов в серии: {c.stories_count}</p>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-[#0F1419]/10 pt-2.5">
                  <button
                    type="button"
                    onClick={() => setManagingId(managingId === c.id ? null : c.id)}
                    className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-semibold border ${
                      managingId === c.id ? 'bg-[#007A87] text-white border-[#007A87]' : 'border-[#0F1419]/15 text-[#0F1419]'
                    }`}
                  >
                    <Link2 className="h-3 w-3" />
                    Порядок ({c.stories_count})
                  </button>

                  {canManage && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEdit(c)}
                        className="rounded-lg border border-[#0F1419]/15 p-1.5 text-[#0F1419]/70"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => handleDelete(c)}
                          className="rounded-lg border border-rose-200 p-1.5 text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {managingCol && (
        <div className="rounded-3xl bg-white border border-[#007A87]/35 p-5 shadow-md space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-bold text-[#0F1419]">Сценарий серии «{managingCol.title.ru}»</h3>
            {canManage && (
              <div className="flex items-center gap-2">
                <select
                  value={addStoryId}
                  onChange={(e) => setAddStoryId(e.target.value ? Number(e.target.value) : '')}
                  className="rounded-full border border-[#0F1419]/15 px-3 py-1.5 text-xs bg-white max-w-xs"
                >
                  <option value="">+ Добавить шаг (Story)...</option>
                  {stories
                    .filter((s) => !managingCol.story_ids.includes(s.id))
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        #{s.id} {s.internal_name || s.title.ru} ({s.status})
                      </option>
                    ))}
                </select>
                <button
                  type="button"
                  disabled={!addStoryId}
                  onClick={() => handleAttachStory(managingCol.id)}
                  className="rounded-full bg-[#007A87] px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
                >
                  Добавить
                </button>
              </div>
            )}
          </div>

          <div className="divide-y divide-[#0F1419]/10">
            {managingCol.story_ids.map((sid, idx) => {
              const st = storyMap.get(sid);
              return (
                <div key={sid} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="font-mono text-[11px] text-[#0F1419]/50">Шаг {idx + 1}:</span>
                    <span className="font-semibold text-[#0F1419] truncate">{st ? st.title.ru : `Story #${sid}`}</span>
                  </div>
                  {canManage && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleReorder(managingCol.id, managingCol.story_ids, idx, -1)}
                        className="rounded-lg border border-[#0F1419]/15 p-1 disabled:opacity-30"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === managingCol.story_ids.length - 1}
                        onClick={() => handleReorder(managingCol.id, managingCol.story_ids, idx, 1)}
                        className="rounded-lg border border-[#0F1419]/15 p-1 disabled:opacity-30"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDetachStory(managingCol.id, sid)}
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-200 px-2 py-1 text-[11px] font-semibold text-amber-700"
                      >
                        <Unlink className="h-3 w-3" />
                        Убрать
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

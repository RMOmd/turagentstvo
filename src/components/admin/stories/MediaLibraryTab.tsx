'use client';

import React, { useState } from 'react';
import {
  CheckCircle2,
  Film,
  Image as ImageIcon,
  Search,
  Trash2,
  Upload,
  Loader2,
  Sparkles,
} from 'lucide-react';
import { formatBytesShort, uploadStoryMediaFile } from '@/lib/story-media-client';
import type { StoryMediaRecord } from '@/types/stories';

interface Props {
  media: StoryMediaRecord[];
  canDelete: boolean;
  maxVideoMb: number;
  onRefresh: () => Promise<void>;
  onSelectMedia?: (media: StoryMediaRecord) => void;
}

export default function MediaLibraryTab({
  media,
  canDelete,
  maxVideoMb,
  onRefresh,
  onSelectMedia,
}: Props) {
  const [filterType, setFilterType] = useState<'all' | 'image' | 'video'>('all');
  const [search, setSearch] = useState('');
  const [uploading, setUploading] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const filtered = media.filter((m) => {
    if (filterType !== 'all' && m.media_type !== filterType) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        m.media_url.toLowerCase().includes(q) ||
        m.storage_key.toLowerCase().includes(q) ||
        (m.alt_text.ru || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setNotice(null);
    try {
      const uploaded = await uploadStoryMediaFile(file);
      await onRefresh();
      setNotice({ type: 'ok', text: `Загружено: ${uploaded.media.media_url}` });
      onSelectMedia?.(uploaded.media);
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Ошибка загрузки' });
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  async function handleDelete(item: StoryMediaRecord) {
    if ((item.usage_count ?? 0) > 0) {
      setNotice({ type: 'err', text: `Файл используется в ${item.usage_count} публикациях — сначала отвяжите его.` });
      return;
    }
    if (!confirm('Удалить неиспользуемый медиафайл?')) return;
    setBusyId(item.id);
    setNotice(null);
    try {
      const res = await fetch(`/api/admin/stories/media?id=${item.id}`, { method: 'DELETE' });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setNotice({ type: 'err', text: data.error || 'Ошибка удаления' });
        return;
      }
      await onRefresh();
      setNotice({ type: 'ok', text: 'Медиафайл удалён.' });
    } finally {
      setBusyId(null);
    }
  }

  async function handleCleanup() {
    if (!confirm('Удалить все неиспользуемые локальные медиафайлы без привязок?')) return;
    setCleaning(true);
    setNotice(null);
    try {
      const res = await fetch('/api/admin/stories/media', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'cleanup' }),
      });
      const data = (await res.json()) as { deletedCount?: number; freedBytes?: number; error?: string };
      if (!res.ok) {
        setNotice({ type: 'err', text: data.error || 'Ошибка очистки' });
        return;
      }
      await onRefresh();
      setNotice({
        type: 'ok',
        text: `Удалено неиспользуемых файлов: ${data.deletedCount ?? 0} (${formatBytesShort(data.freedBytes ?? 0)})`,
      });
    } finally {
      setCleaning(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-white border border-[#0F1419]/10 p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-[#0F1419]/40 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Поиск по URL / alt..."
              className="rounded-full border border-[#0F1419]/15 pl-8 pr-3.5 py-1.5 text-xs outline-none focus:border-[#007A87]"
            />
          </div>
          {(['all', 'image', 'video'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setFilterType(t)}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
                filterType === t ? 'bg-[#0F1419] text-white' : 'bg-[#0F1419]/5 text-[#0F1419]/70'
              }`}
            >
              {t === 'all' ? 'Все' : t === 'image' ? 'Фото' : 'Видео MP4'}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canDelete && (
            <button
              type="button"
              disabled={cleaning}
              onClick={handleCleanup}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#0F1419]/15 px-3.5 py-1.5 text-xs font-semibold text-[#0F1419]/80 hover:border-rose-400 hover:text-rose-700 disabled:opacity-50"
            >
              {cleaning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
              Очистить неиспользуемые
            </button>
          )}

          <label className="inline-flex items-center gap-1.5 rounded-full bg-[#007A87] px-4 py-2 text-xs font-semibold text-white cursor-pointer hover:bg-[#0F1419] transition-colors">
            {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
            Загрузить фото / MP4 (до {maxVideoMb} МБ)
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif,video/mp4"
              className="hidden"
              disabled={uploading}
              onChange={handleUpload}
            />
          </label>
        </div>
      </div>

      {notice && (
        <div
          className={`rounded-2xl border px-4 py-2.5 text-xs font-medium ${
            notice.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-700'
          }`}
        >
          {notice.text}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {filtered.map((item) => (
          <div key={item.id} className="rounded-2xl bg-white border border-[#0F1419]/10 overflow-hidden shadow-sm flex flex-col">
            <div className="relative h-44 bg-[#0F1419]/90 overflow-hidden">
              {item.media_type === 'video' ? (
                item.poster_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={item.poster_url} alt={item.alt_text.ru || 'Video poster'} className="h-full w-full object-cover" />
                ) : (
                  <video src={item.media_url} muted playsInline preload="metadata" className="h-full w-full object-cover" />
                )
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={item.media_url} alt={item.alt_text.ru || 'Media'} className="h-full w-full object-cover" />
              )}
              <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-full bg-black/70 px-2 py-0.5 text-[10px] font-semibold text-white">
                {item.media_type === 'video' ? <Film className="h-3 w-3 text-[#D96B27]" /> : <ImageIcon className="h-3 w-3 text-[#007A87]" />}
                {item.media_type === 'video' ? 'MP4' : 'Фото'}
                {item.duration_seconds ? ` · ${Math.round(item.duration_seconds)}с` : ''}
              </span>
              <span
                className={`absolute top-2 right-2 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  (item.usage_count ?? 0) > 0 ? 'bg-emerald-500 text-white' : 'bg-white/90 text-[#0F1419]/70'
                }`}
              >
                Связей: {item.usage_count ?? 0}
              </span>
            </div>

            <div className="p-3 space-y-2 flex-1 flex flex-col justify-between text-xs">
              <div className="space-y-0.5">
                <p className="font-mono text-[10px] text-[#0F1419]/55 truncate" title={item.media_url}>
                  {item.media_url}
                </p>
                <p className="text-[11px] text-[#0F1419]/70">
                  {formatBytesShort(item.file_size)}
                  {item.width && item.height ? ` · ${item.width}×${item.height}` : ''}
                </p>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                {onSelectMedia ? (
                  <button
                    type="button"
                    onClick={() => onSelectMedia(item)}
                    className="inline-flex items-center gap-1 rounded-full bg-[#007A87]/10 px-3 py-1 text-[11px] font-semibold text-[#007A87] hover:bg-[#007A87] hover:text-white"
                  >
                    <CheckCircle2 className="h-3 w-3" />
                    Выбрать
                  </button>
                ) : (
                  <span className="text-[10px] text-[#0F1419]/45">ID #{item.id}</span>
                )}

                {canDelete && (
                  <button
                    type="button"
                    disabled={busyId === item.id || (item.usage_count ?? 0) > 0}
                    onClick={() => handleDelete(item)}
                    title={(item.usage_count ?? 0) > 0 ? 'Используется в публикациях' : 'Удалить'}
                    className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50 disabled:opacity-35"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

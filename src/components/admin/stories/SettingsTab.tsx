'use client';

import React, { useState } from 'react';
import { Check, Loader2, Shield, ShieldAlert } from 'lucide-react';
import type { AdminRole } from '@/types/admin';
import type { StoriesModuleSettings } from '@/types/stories';

interface Props {
  settings: StoriesModuleSettings;
  adminRole: AdminRole;
  onUpdated: (next: StoriesModuleSettings) => void;
}

export default function SettingsTab({ settings, adminRole, onUpdated }: Props) {
  const [draft, setDraft] = useState<StoriesModuleSettings>({ ...settings });
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const isSuperadmin = adminRole === 'superadmin';

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!isSuperadmin) return;
    setSaving(true);
    setMessage(null);
    try {
      const res = await fetch('/api/admin/stories/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(draft),
      });
      const data = (await res.json()) as { settings?: StoriesModuleSettings; error?: string };
      if (!res.ok || !data.settings) {
        setMessage({ type: 'err', text: data.error || 'Не удалось сохранить настройки' });
        return;
      }
      setDraft(data.settings);
      onUpdated(data.settings);
      setMessage({ type: 'ok', text: 'Настройки модуля сохранены и применены.' });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSave} className="rounded-3xl bg-white border border-[#0F1419]/10 p-6 shadow-sm space-y-6 max-w-3xl">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-[#0F1419] flex items-center gap-2">
            <Shield className="h-4 w-4 text-[#007A87]" />
            Настройки и права модуля Travel Stories
          </h2>
          <p className="text-xs text-[#0F1419]/60 mt-0.5">
            Серверное разграничение прав для ролей Administrator (superadmin) и Editor (editor), а также параметры плеера и загрузки видео.
          </p>
        </div>
      </div>

      {!isSuperadmin && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
          <ShieldAlert className="h-4 w-4 shrink-0" />
          Ваша роль — Editor. Вы можете просматривать параметры, но менять системные настройки и права может только Administrator (superadmin).
        </div>
      )}

      {message && (
        <div
          className={`rounded-2xl border px-4 py-2.5 text-xs font-medium ${
            message.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-700'
          }`}
        >
          {message.text}
        </div>
      )}

      <div className="space-y-3">
        <h3 className="text-xs font-bold uppercase tracking-wider text-[#0F1419]/55">Права роли Editor</h3>
        <label className="flex items-center justify-between gap-4 rounded-2xl border border-[#0F1419]/10 p-3.5 cursor-pointer">
          <div>
            <p className="text-xs font-semibold text-[#0F1419]">Разрешить публикацию и смену статуса (Publish / Schedule)</p>
            <p className="text-[11px] text-[#0F1419]/55">Если выключено, редактор может сохранять публикации только в черновик (Draft).</p>
          </div>
          <input
            type="checkbox"
            disabled={!isSuperadmin}
            checked={draft.editor_can_publish}
            onChange={(e) => setDraft({ ...draft, editor_can_publish: e.target.checked })}
            className="h-4 w-4 accent-[#007A87]"
          />
        </label>

        <label className="flex items-center justify-between gap-4 rounded-2xl border border-[#0F1419]/10 p-3.5 cursor-pointer">
          <div>
            <p className="text-xs font-semibold text-[#0F1419]">Разрешить удаление Stories, Highlights, Collections и медиа</p>
            <p className="text-[11px] text-[#0F1419]/55">По умолчанию выключено: редактор может переносить в архив, но не удалять навсегда.</p>
          </div>
          <input
            type="checkbox"
            disabled={!isSuperadmin}
            checked={draft.editor_can_delete}
            onChange={(e) => setDraft({ ...draft, editor_can_delete: e.target.checked })}
            className="h-4 w-4 accent-[#007A87]"
          />
        </label>

        <label className="flex items-center justify-between gap-4 rounded-2xl border border-[#0F1419]/10 p-3.5 cursor-pointer">
          <div>
            <p className="text-xs font-semibold text-[#0F1419]">Разрешить управление сериями (Collections)</p>
            <p className="text-[11px] text-[#0F1419]/55">Создание, редактирование и перестановка шагов внутри тематических серий.</p>
          </div>
          <input
            type="checkbox"
            disabled={!isSuperadmin}
            checked={draft.editor_can_manage_collections}
            onChange={(e) => setDraft({ ...draft, editor_can_manage_collections: e.target.checked })}
            className="h-4 w-4 accent-[#007A87]"
          />
        </label>
      </div>

      <div className="space-y-3">
        <h3 className="text-xs font-bold uppercase tracking-wider text-[#0F1419]/55">Плеер и загрузка медиа</h3>
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="block text-[11px] font-semibold text-[#0F1419]/70 mb-1">
              Показ фото (сек по умолчанию)
            </label>
            <input
              type="number"
              min={3}
              max={20}
              disabled={!isSuperadmin}
              value={draft.default_photo_duration}
              onChange={(e) => setDraft({ ...draft, default_photo_duration: Number(e.target.value) })}
              className="w-full rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs disabled:opacity-55"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[#0F1419]/70 mb-1">
              Порог досмотра видео (%)
            </label>
            <input
              type="number"
              min={50}
              max={100}
              disabled={!isSuperadmin}
              value={draft.video_completion_threshold}
              onChange={(e) => setDraft({ ...draft, video_completion_threshold: Number(e.target.value) })}
              className="w-full rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs disabled:opacity-55"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[#0F1419]/70 mb-1">
              Макс. размер MP4 (МБ)
            </label>
            <input
              type="number"
              min={5}
              max={100}
              disabled={!isSuperadmin}
              value={draft.max_video_mb}
              onChange={(e) => setDraft({ ...draft, max_video_mb: Number(e.target.value) })}
              className="w-full rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs disabled:opacity-55"
            />
          </div>
        </div>
      </div>

      {isSuperadmin && (
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#0F1419] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#007A87] disabled:opacity-50"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
            Сохранить настройки
          </button>
        </div>
      )}
    </form>
  );
}

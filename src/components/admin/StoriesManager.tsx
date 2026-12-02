'use client';

import React, { useState } from 'react';
import {
  Plus,
  Pencil,
  Trash2,
  ArrowUp,
  ArrowDown,
  Upload,
  Eye,
  EyeOff,
  X,
  Sparkles,
  Check,
} from 'lucide-react';
import type {
  LocalizedBulletsMap,
  LocalizedTextMap,
  StoryRecord,
  StoryRingAccent,
  StorySlide,
} from '@/types/admin';
import type { CountryInfo, HotelSearchParams } from '@/types/travel';

interface Props {
  initialStories: StoryRecord[];
  countries: CountryInfo[];
}

type EditLang = 'ru' | 'ro' | 'en';

interface DraftStory {
  id?: number;
  slug: string;
  ring_title: LocalizedTextMap;
  ring_image_url: string;
  ring_accent: StoryRingAccent;
  slides: StorySlide[];
  filter: Partial<HotelSearchParams>;
  sort_order: number;
  is_active: boolean;
  starts_at: string;
  ends_at: string;
}

function getRingGradient(accent: StoryRingAccent, active: boolean): string {
  if (!active) return 'rgba(15,20,25,0.22)';
  if (accent === 'amber') return 'linear-gradient(135deg, #D96B27 0%, #F59E0B 100%)';
  if (accent === 'dark') return 'linear-gradient(135deg, #0F1419 0%, #475569 100%)';
  return 'linear-gradient(135deg, #007A87 0%, #D96B27 100%)';
}

function createEmptySlide(idx: number, imageUrl = ''): StorySlide {
  return {
    id: `slide_${idx}_${Date.now()}`,
    image_url:
      imageUrl ||
      'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=900&q=80',
    badge: { ru: 'Подборка RMO', ro: 'Selecție RMO', en: 'RMO Pick' },
    title: { ru: 'Новая акция из Кишинёва', ro: 'Ofertă nouă din Chișinău', en: 'New deal from Chisinau' },
    subtitle: { ru: 'Короткое описание предложения', ro: 'Descriere scurtă', en: 'Short offer summary' },
    bullets: { ru: [], ro: [], en: [] },
    cta_text: { ru: 'Смотреть эти отели', ro: 'Vezi aceste hoteluri', en: 'View these hotels' },
  };
}

function toDraft(story?: StoryRecord, nextOrder = 60): DraftStory {
  if (!story) {
    return {
      slug: '',
      ring_title: { ru: '', ro: '', en: '' },
      ring_image_url:
        'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=900&q=80',
      ring_accent: 'teal',
      slides: [createEmptySlide(1)],
      filter: { country: '', sort_by: 'final_score_10', sort_dir: 'desc' },
      sort_order: nextOrder,
      is_active: true,
      starts_at: '',
      ends_at: '',
    };
  }
  return {
    id: story.id,
    slug: story.slug,
    ring_title: { ...story.ring_title },
    ring_image_url: story.ring_image_url,
    ring_accent: story.ring_accent,
    slides: story.slides.map((s) => ({
      ...s,
      badge: { ...s.badge },
      title: { ...s.title },
      subtitle: { ...s.subtitle },
      bullets: {
        ru: [...(s.bullets?.ru ?? [])],
        ro: [...(s.bullets?.ro ?? [])],
        en: [...(s.bullets?.en ?? [])],
      },
      cta_text: { ...s.cta_text },
    })),
    filter: { ...story.filter },
    sort_order: story.sort_order,
    is_active: story.is_active === 1,
    starts_at: story.starts_at || '',
    ends_at: story.ends_at || '',
  };
}

function summarizeFilter(f: Partial<HotelSearchParams>): string {
  const parts: string[] = [];
  if (f.country) parts.push(f.country);
  if (f.no_visa) parts.push('Без визы');
  if (f.has_heated_pool) parts.push('Подогрев');
  if (f.min_food_score) parts.push(`Еда ${f.min_food_score}+`);
  if (f.min_score) parts.push(`Рейтинг ${f.min_score}+`);
  if (f.max_sea_distance_m) parts.push(`Море ≤${f.max_sea_distance_m}м`);
  if (f.near_events) parts.push('События EU');
  if (parts.length === 0) parts.push(f.sort_by === 'base_price_night_rub' ? 'Выгодная цена' : 'Все отели');
  return parts.join(' · ');
}

export default function StoriesManager({ initialStories, countries }: Props) {
  const [stories, setStories] = useState<StoryRecord[]>(initialStories);
  const [draft, setDraft] = useState<DraftStory | null>(null);
  const [activeSlideIdx, setActiveSlideIdx] = useState(0);
  const [editLang, setEditLang] = useState<EditLang>('ru');
  const [saving, setSaving] = useState(false);
  const [uploadingTarget, setUploadingTarget] = useState<'ring' | 'slide' | null>(null);
  const [countryPickerOpen, setCountryPickerOpen] = useState(false);
  const [countrySearch, setCountrySearch] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function uploadImage(file: File, target: 'ring' | 'slide') {
    if (!draft) return;
    setUploadingTarget(target);
    setError('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/admin/uploads/story', { method: 'POST', body: fd });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        setError(data.error || 'Ошибка загрузки файла');
        return;
      }
      if (target === 'ring') {
        setDraft((prev) => (prev ? { ...prev, ring_image_url: data.url! } : prev));
      } else {
        setDraft((prev) => {
          if (!prev) return prev;
          const nextSlides = [...prev.slides];
          nextSlides[activeSlideIdx] = { ...nextSlides[activeSlideIdx], image_url: data.url! };
          return { ...prev, slides: nextSlides };
        });
      }
    } finally {
      setUploadingTarget(null);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!draft) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const payload = {
        slug: draft.slug || undefined,
        ring_title: draft.ring_title,
        ring_image_url: draft.ring_image_url,
        ring_accent: draft.ring_accent,
        slides: draft.slides,
        filter: draft.filter,
        sort_order: draft.sort_order,
        is_active: draft.is_active ? 1 : 0,
        starts_at: draft.starts_at || null,
        ends_at: draft.ends_at || null,
      };

      const isEdit = Boolean(draft.id);
      const res = await fetch(isEdit ? `/api/admin/stories/${draft.id}` : '/api/admin/stories', {
        method: isEdit ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { story?: StoryRecord; error?: string };
      if (!res.ok || !data.story) {
        setError(data.error || 'Не удалось сохранить сторис');
        return;
      }
      if (isEdit) {
        setStories((prev) =>
          prev
            .map((s) => (s.id === data.story!.id ? data.story! : s))
            .sort((a, b) => a.sort_order - b.sort_order || a.id - b.id)
        );
        setNotice(`Обновлена сторис «${data.story.ring_title.ru}»`);
      } else {
        setStories((prev) =>
          [...prev, data.story!].sort((a, b) => a.sort_order - b.sort_order || a.id - b.id)
        );
        setNotice(`Создана сторис «${data.story.ring_title.ru}»`);
      }
      setDraft(null);
    } finally {
      setSaving(false);
    }
  }

  async function togglePublish(story: StoryRecord) {
    const res = await fetch(`/api/admin/stories/${story.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ is_active: story.is_active === 1 ? 0 : 1 }),
    });
    const data = (await res.json()) as { story?: StoryRecord };
    if (res.ok && data.story) {
      setStories((prev) => prev.map((s) => (s.id === story.id ? data.story! : s)));
    }
  }

  async function moveOrder(index: number, delta: -1 | 1) {
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= stories.length) return;
    const current = stories[index];
    const swapWith = stories[targetIdx];

    const newOrderCurrent = swapWith.sort_order === current.sort_order ? current.sort_order + delta : swapWith.sort_order;
    const newOrderSwap = current.sort_order;

    await Promise.all([
      fetch(`/api/admin/stories/${current.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sort_order: newOrderCurrent }),
      }),
      fetch(`/api/admin/stories/${swapWith.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sort_order: newOrderSwap }),
      }),
    ]);

    const res = await fetch('/api/admin/stories');
    const data = (await res.json()) as { stories?: StoryRecord[] };
    if (data.stories) setStories(data.stories);
  }

  async function handleDelete(story: StoryRecord) {
    if (!confirm(`Удалить сторис «${story.ring_title.ru}»?`)) return;
    const res = await fetch(`/api/admin/stories/${story.id}`, { method: 'DELETE' });
    if (res.ok) {
      setStories((prev) => prev.filter((s) => s.id !== story.id));
      setNotice(`Удалена сторис «${story.ring_title.ru}»`);
    }
  }

  const currentSlide = draft?.slides[activeSlideIdx] ?? draft?.slides[0];

  function updateSlideField<K extends keyof StorySlide>(key: K, val: StorySlide[K]) {
    setDraft((prev) => {
      if (!prev) return prev;
      const nextSlides = [...prev.slides];
      nextSlides[activeSlideIdx] = { ...nextSlides[activeSlideIdx], [key]: val };
      return { ...prev, slides: nextSlides };
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#0F1419] flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-[#D96B27]" />
            Управление Stories ({stories.length})
          </h1>
          <p className="text-xs text-[#0F1419]/60">
            Изменения сразу отображаются в кружочках на главной странице сайта «AERO // ROUTE».
          </p>
        </div>

        <button
          onClick={() => {
            const maxOrder = stories.reduce((m, s) => Math.max(m, s.sort_order), 0);
            setActiveSlideIdx(0);
            setEditLang('ru');
            setCountryPickerOpen(false);
            setCountrySearch('');
            setError('');
            setDraft(toDraft(undefined, maxOrder + 10));
          }}
          className="inline-flex items-center gap-1.5 rounded-full bg-[#007A87] px-4 py-2 text-xs font-semibold text-white hover:bg-[#006470] transition-colors shadow-sm"
        >
          <Plus className="h-4 w-4" />
          Добавить сторис
        </button>
      </div>

      {notice && (
        <div className="rounded-xl bg-[#007A87]/10 border border-[#007A87]/30 px-4 py-2.5 text-xs font-medium text-[#007A87] flex items-center justify-between">
          <span className="flex items-center gap-1.5">
            <Check className="h-4 w-4" /> {notice}
          </span>
          <button onClick={() => setNotice('')} className="text-[#007A87] font-bold">×</button>
        </div>
      )}

      {error && !draft && (
        <div className="rounded-xl bg-[#D96B27]/15 border border-[#D96B27]/40 px-4 py-2.5 text-xs font-medium text-[#9f3f06]">
          {error}
        </div>
      )}

      {/* Живой предпросмотр ленты кружочков как на главной */}
      <div className="rounded-2xl bg-[#0F1419] text-white p-4 space-y-2 border border-white/10">
        <div className="text-[10px] uppercase tracking-wider text-white/50">
          Превью активных Stories на витрине
        </div>
        <div className="flex items-start gap-5 overflow-x-auto pb-1 no-scrollbar">
          {stories.filter((s) => s.is_active === 1).map((story) => (
            <div key={story.id} className="shrink-0 flex flex-col items-center gap-1 w-20 text-center">
              <div
                style={{
                  width: 56,
                  height: 56,
                  padding: 2.5,
                  borderRadius: '9999px',
                  background: getRingGradient(story.ring_accent, true),
                }}
              >
                <img
                  src={story.ring_image_url}
                  alt={story.ring_title.ru}
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit: 'cover',
                    borderRadius: '9999px',
                    border: '2px solid #0F1419',
                    display: 'block',
                  }}
                />
              </div>
              <span className="text-[11px] font-medium text-white/90 leading-tight line-clamp-2">
                {story.ring_title.ru}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Список карточек Stories */}
      <div className="grid grid-cols-1 gap-3">
        {stories.map((story, idx) => (
          <div
            key={story.id}
            className={`rounded-2xl bg-white border p-4 shadow-sm flex flex-wrap items-center justify-between gap-4 transition-opacity ${
              story.is_active === 1 ? 'border-[#0F1419]/10' : 'border-[#0F1419]/10 opacity-65'
            }`}
          >
            <div className="flex items-center gap-3.5 min-w-0 flex-1">
              <div
                style={{
                  width: 54,
                  height: 54,
                  padding: 2.5,
                  borderRadius: '9999px',
                  background: getRingGradient(story.ring_accent, story.is_active === 1),
                }}
                className="shrink-0"
              >
                <img
                  src={story.ring_image_url}
                  alt={story.ring_title.ru}
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit: 'cover',
                    borderRadius: '9999px',
                    border: '2px solid #FFFFFF',
                    display: 'block',
                  }}
                />
              </div>

              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-sm text-[#0F1419]">{story.ring_title.ru}</span>
                  <span className="rounded-full bg-[#F4F6F9] px-2 py-0.5 text-[10px] font-semibold text-[#0F1419]/70">
                    {story.slides.length} слайд(а)
                  </span>
                  <span className="rounded-full bg-[#007A87]/10 px-2 py-0.5 text-[10px] font-semibold text-[#007A87]">
                    {summarizeFilter(story.filter)}
                  </span>
                  {story.is_active === 0 && (
                    <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-700">
                      Скрыта
                    </span>
                  )}
                </div>
                <div className="text-xs text-[#0F1419]/65 truncate">
                  {story.slides[0]?.title.ru} · RO: {story.ring_title.ro} · EN: {story.ring_title.en}
                </div>
                {(story.starts_at || story.ends_at) && (
                  <div className="text-[11px] text-[#0F1419]/50">
                    Показ: {story.starts_at || '…'} — {story.ends_at || '…'}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                onClick={() => moveOrder(idx, -1)}
                disabled={idx === 0}
                title="Выше"
                className="rounded-lg border border-[#0F1419]/15 p-2 text-[#0F1419]/70 hover:border-[#007A87] disabled:opacity-30"
              >
                <ArrowUp className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={() => moveOrder(idx, 1)}
                disabled={idx === stories.length - 1}
                title="Ниже"
                className="rounded-lg border border-[#0F1419]/15 p-2 text-[#0F1419]/70 hover:border-[#007A87] disabled:opacity-30"
              >
                <ArrowDown className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={() => togglePublish(story)}
                title={story.is_active === 1 ? 'Скрыть' : 'Опубликовать'}
                className={`rounded-lg border px-2.5 py-2 text-xs font-semibold inline-flex items-center gap-1 ${
                  story.is_active === 1
                    ? 'border-[#007A87]/30 bg-[#007A87]/10 text-[#007A87]'
                    : 'border-[#0F1419]/15 bg-[#F4F6F9] text-[#0F1419]/60'
                }`}
              >
                {story.is_active === 1 ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                <span className="hidden sm:inline">{story.is_active === 1 ? 'Активна' : 'Скрыта'}</span>
              </button>
              <button
                onClick={() => {
                  setActiveSlideIdx(0);
                  setEditLang('ru');
                  setCountryPickerOpen(false);
                  setCountrySearch('');
                  setError('');
                  setDraft(toDraft(story));
                }}
                className="rounded-lg border border-[#0F1419]/15 px-3 py-2 text-xs font-semibold text-[#0F1419] hover:border-[#007A87] inline-flex items-center gap-1"
              >
                <Pencil className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Изменить</span>
              </button>
              <button
                onClick={() => handleDelete(story)}
                title="Удалить"
                className="rounded-lg border border-rose-200 bg-rose-50 p-2 text-rose-700 hover:bg-rose-100"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Модалка редактора / создания сторис */}
      {draft && currentSlide && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 50,
            overflowY: 'auto',
            WebkitOverflowScrolling: 'touch',
            padding: 12,
          }}
          className="bg-black/75 backdrop-blur-sm flex items-start sm:items-center justify-center"
          onClick={() => setDraft(null)}
        >
          <form
            onSubmit={handleSave}
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: 960,
              maxHeight: 'calc(100dvh - 24px)',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
            }}
            className="my-auto rounded-2xl sm:rounded-3xl bg-white shadow-2xl"
          >
            {/* Шапка модалки */}
            <div className="shrink-0 flex items-center justify-between border-b border-[#0F1419]/10 px-4 py-3.5 sm:px-6 bg-white">
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-bold text-[#0F1419] truncate">
                  {draft.id ? 'Редактировать сторис' : 'Новая сторис'}
                </h2>
                <p className="text-[11px] sm:text-xs text-[#0F1419]/60 truncate">
                  Поддержка RU / RO / EN (фолбэк на RU) и мультислайды
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDraft(null)}
                className="shrink-0 rounded-full p-1.5 hover:bg-[#F4F6F9]"
              >
                <X className="h-5 w-5 text-[#0F1419]/60" />
              </button>
            </div>

            {/* Прокручиваемое тело редактора */}
            <div
              style={{
                flex: 1,
                minHeight: 0,
                overflowY: 'auto',
                WebkitOverflowScrolling: 'touch',
              }}
              className="p-4 sm:p-6 space-y-4"
            >
              {error && (
                <div className="rounded-xl bg-[#D96B27]/15 border border-[#D96B27]/40 px-3.5 py-2.5 text-xs text-[#9f3f06]">
                  {error}
                </div>
              )}

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24, alignItems: 'flex-start' }}>
                <div style={{ flex: '1 1 460px', minWidth: 0 }} className="space-y-5">
                  {/* Переключатель языка полей */}
                  <div className="flex items-center justify-between gap-2 rounded-xl bg-[#F4F6F9] p-2">
                    <span className="text-xs font-semibold text-[#0F1419]/75 pl-2">Язык текстов:</span>
                    <div className="flex gap-1">
                      {(['ru', 'ro', 'en'] as const).map((l) => (
                        <button
                          type="button"
                          key={l}
                          onClick={() => setEditLang(l)}
                          className={`rounded-lg px-3 py-1 text-xs font-bold uppercase ${
                            editLang === l ? 'bg-[#0F1419] text-white' : 'bg-white text-[#0F1419]/70'
                          }`}
                        >
                          {l}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Настройки кружочка */}
                  <div className="rounded-2xl border border-[#0F1419]/10 p-4 space-y-3 overflow-hidden">
                    <div className="text-xs font-bold uppercase tracking-wider text-[#007A87]">
                      1. Кружочек на витрине
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="min-w-0">
                        <label className="block text-[11px] font-medium text-[#0F1419]/70 mb-1">
                          Короткая подпись ({editLang.toUpperCase()})
                        </label>
                        <input
                          required={editLang === 'ru'}
                          value={draft.ring_title[editLang]}
                          onChange={(e) =>
                            setDraft({
                              ...draft,
                              ring_title: { ...draft.ring_title, [editLang]: e.target.value },
                            })
                          }
                          placeholder="Например: Горящий RMO"
                          className="w-full min-w-0 rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs outline-none focus:border-[#007A87]"
                        />
                      </div>
                      <div className="min-w-0">
                        <label className="block text-[11px] font-medium text-[#0F1419]/70 mb-1">
                          Акцент рамки и порядок
                        </label>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {(
                            [
                              ['teal', 'Бирюза', '#007A87'],
                              ['amber', 'Янтарь', '#D96B27'],
                              ['dark', 'Графит', '#0F1419'],
                            ] as const
                          ).map(([acc, lbl, dotColor]) => (
                            <button
                              type="button"
                              key={acc}
                              onClick={() => setDraft({ ...draft, ring_accent: acc })}
                              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition-colors ${
                                draft.ring_accent === acc
                                  ? 'border-[#0F1419] bg-[#0F1419] text-white'
                                  : 'border-[#0F1419]/15 bg-white text-[#0F1419]/75'
                              }`}
                            >
                              <span
                                style={{
                                  width: 8,
                                  height: 8,
                                  borderRadius: '9999px',
                                  backgroundColor: dotColor,
                                  display: 'inline-block',
                                }}
                              />
                              {lbl}
                            </button>
                          ))}
                          <input
                            type="number"
                            value={draft.sort_order}
                            onChange={(e) => setDraft({ ...draft, sort_order: Number(e.target.value) || 0 })}
                            style={{ width: 56 }}
                            className="shrink-0 rounded-lg border border-[#0F1419]/15 px-2 py-1.5 text-xs text-center"
                            title="Порядок сортировки"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="min-w-0">
                      <label className="block text-[11px] font-medium text-[#0F1419]/70 mb-1">
                        Обложка кружочка (URL или файл)
                      </label>
                      <div className="flex flex-wrap sm:flex-nowrap gap-2 min-w-0">
                        <input
                          required
                          value={draft.ring_image_url}
                          onChange={(e) => setDraft({ ...draft, ring_image_url: e.target.value })}
                          className="flex-1 min-w-0 rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs outline-none focus:border-[#007A87]"
                        />
                        <label className="shrink-0 cursor-pointer inline-flex items-center gap-1.5 rounded-xl border border-[#0F1419]/15 bg-[#F4F6F9] px-3 py-2 text-xs font-semibold hover:border-[#007A87]">
                          <Upload className="h-3.5 w-3.5 text-[#007A87]" />
                          {uploadingTarget === 'ring' ? '...' : 'Загрузить'}
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp,image/gif"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) uploadImage(f, 'ring');
                            }}
                          />
                        </label>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1 items-center">
                      <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                        <input
                          type="checkbox"
                          checked={draft.is_active}
                          onChange={(e) => setDraft({ ...draft, is_active: e.target.checked })}
                          className="accent-[#007A87]"
                        />
                        Показывать на сайте
                      </label>
                      <input
                        type="date"
                        value={draft.starts_at}
                        onChange={(e) => setDraft({ ...draft, starts_at: e.target.value })}
                        className="w-full min-w-0 rounded-xl border border-[#0F1419]/15 px-2.5 py-1.5 text-xs"
                        title="Дата начала показа"
                      />
                      <input
                        type="date"
                        value={draft.ends_at}
                        onChange={(e) => setDraft({ ...draft, ends_at: e.target.value })}
                        className="w-full min-w-0 rounded-xl border border-[#0F1419]/15 px-2.5 py-1.5 text-xs"
                        title="Дата окончания показа"
                      />
                    </div>
                  </div>

                  {/* Настройки слайдов */}
                  <div className="rounded-2xl border border-[#0F1419]/10 p-4 space-y-3 overflow-hidden">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs font-bold uppercase tracking-wider text-[#D96B27]">
                        2. Слайды ({draft.slides.length})
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {draft.slides.map((s, idx) => (
                          <button
                            type="button"
                            key={s.id}
                            onClick={() => setActiveSlideIdx(idx)}
                            className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                              idx === activeSlideIdx ? 'bg-[#0F1419] text-white' : 'bg-[#F4F6F9] text-[#0F1419]/75'
                            }`}
                          >
                            Слайд {idx + 1}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => {
                            const next = [...draft.slides, createEmptySlide(draft.slides.length + 1, draft.ring_image_url)];
                            setDraft({ ...draft, slides: next });
                            setActiveSlideIdx(next.length - 1);
                          }}
                          className="rounded-lg border border-[#007A87] px-2.5 py-1 text-xs font-semibold text-[#007A87]"
                        >
                          + Слайд
                        </button>
                        {draft.slides.length > 1 && (
                          <button
                            type="button"
                            onClick={() => {
                              const filtered = draft.slides.filter((_, i) => i !== activeSlideIdx);
                              setDraft({ ...draft, slides: filtered });
                              setActiveSlideIdx(Math.max(0, activeSlideIdx - 1));
                            }}
                            className="rounded-lg bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700"
                          >
                            Удалить слайд
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="min-w-0">
                      <label className="block text-[11px] font-medium text-[#0F1419]/70 mb-1">
                        Фото слайда (URL или файл)
                      </label>
                      <div className="flex flex-wrap sm:flex-nowrap gap-2 min-w-0">
                        <input
                          required
                          value={currentSlide.image_url}
                          onChange={(e) => updateSlideField('image_url', e.target.value)}
                          className="flex-1 min-w-0 rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs outline-none focus:border-[#007A87]"
                        />
                        <label className="shrink-0 cursor-pointer inline-flex items-center gap-1.5 rounded-xl border border-[#0F1419]/15 bg-[#F4F6F9] px-3 py-2 text-xs font-semibold hover:border-[#007A87]">
                          <Upload className="h-3.5 w-3.5 text-[#007A87]" />
                          {uploadingTarget === 'slide' ? '...' : 'Загрузить'}
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp,image/gif"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) uploadImage(f, 'slide');
                            }}
                          />
                        </label>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="min-w-0">
                        <label className="block text-[11px] font-medium text-[#0F1419]/70 mb-1">
                          Бейдж ({editLang.toUpperCase()})
                        </label>
                        <input
                          value={currentSlide.badge[editLang]}
                          onChange={(e) =>
                            updateSlideField('badge', { ...currentSlide.badge, [editLang]: e.target.value })
                          }
                          className="w-full min-w-0 rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs outline-none focus:border-[#007A87]"
                        />
                      </div>
                      <div className="min-w-0">
                        <label className="block text-[11px] font-medium text-[#0F1419]/70 mb-1">
                          Кнопка CTA ({editLang.toUpperCase()})
                        </label>
                        <input
                          value={currentSlide.cta_text[editLang]}
                          onChange={(e) =>
                            updateSlideField('cta_text', { ...currentSlide.cta_text, [editLang]: e.target.value })
                          }
                          className="w-full min-w-0 rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs outline-none focus:border-[#007A87]"
                        />
                      </div>
                    </div>

                    <div className="min-w-0">
                      <label className="block text-[11px] font-medium text-[#0F1419]/70 mb-1">
                        Заголовок слайда ({editLang.toUpperCase()})
                      </label>
                      <input
                        required={editLang === 'ru'}
                        value={currentSlide.title[editLang]}
                        onChange={(e) =>
                          updateSlideField('title', { ...currentSlide.title, [editLang]: e.target.value })
                        }
                        className="w-full min-w-0 rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs outline-none focus:border-[#007A87]"
                      />
                    </div>

                    <div className="min-w-0">
                      <label className="block text-[11px] font-medium text-[#0F1419]/70 mb-1">
                        Подзаголовок ({editLang.toUpperCase()})
                      </label>
                      <input
                        value={currentSlide.subtitle[editLang]}
                        onChange={(e) =>
                          updateSlideField('subtitle', { ...currentSlide.subtitle, [editLang]: e.target.value })
                        }
                        className="w-full min-w-0 rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs outline-none focus:border-[#007A87]"
                      />
                    </div>

                    <div className="min-w-0">
                      <label className="block text-[11px] font-medium text-[#0F1419]/70 mb-1">
                        Пункты списка ({editLang.toUpperCase()}, каждый с новой строки)
                      </label>
                      <textarea
                        rows={3}
                        value={(currentSlide.bullets?.[editLang] ?? []).join('\n')}
                        onChange={(e) =>
                          updateSlideField('bullets', {
                            ...(currentSlide.bullets || { ru: [], ro: [], en: [] }),
                            [editLang]: e.target.value.split('\n'),
                          })
                        }
                        className="w-full min-w-0 rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs outline-none focus:border-[#007A87]"
                      />
                    </div>
                  </div>

                  {/* Фильтр витрины при клике CTA */}
                  <div className="rounded-2xl border border-[#0F1419]/10 p-4 space-y-3">
                    <div className="text-xs font-bold uppercase tracking-wider text-[#007A87]">
                      3. Фильтр отелей при нажатии CTA
                    </div>

                    {/* Кастомный список стран без вылета нативного select на мобильном */}
                    <div className="relative">
                      <label className="block text-[11px] font-medium text-[#0F1419]/70 mb-1">
                        Страна назначения
                      </label>
                      <button
                        type="button"
                        onClick={() => setCountryPickerOpen((v) => !v)}
                        className="w-full rounded-xl border border-[#0F1419]/15 bg-white px-3 py-2 text-xs text-left flex items-center justify-between hover:border-[#007A87]"
                      >
                        <span>{draft.filter.country || 'Любая страна'}</span>
                        <span className="text-[#0F1419]/50">{countryPickerOpen ? '▲' : '▼'}</span>
                      </button>

                      {countryPickerOpen && (
                        <div className="mt-1.5 rounded-xl border border-[#0F1419]/15 bg-white p-2 shadow-lg space-y-1.5">
                          <input
                            value={countrySearch}
                            onChange={(e) => setCountrySearch(e.target.value)}
                            placeholder="Поиск страны..."
                            className="w-full rounded-lg border border-[#0F1419]/15 px-2.5 py-1.5 text-xs outline-none focus:border-[#007A87]"
                          />
                          <div style={{ maxHeight: 160, overflowY: 'auto' }} className="space-y-0.5">
                            <button
                              type="button"
                              onClick={() => {
                                setDraft({ ...draft, filter: { ...draft.filter, country: '' } });
                                setCountryPickerOpen(false);
                              }}
                              className={`w-full text-left rounded-lg px-2.5 py-1.5 text-xs ${
                                !draft.filter.country ? 'bg-[#007A87] text-white font-semibold' : 'hover:bg-[#F4F6F9]'
                              }`}
                            >
                              Любая страна
                            </button>
                            {countries
                              .filter((c) =>
                                !countrySearch.trim()
                                  ? true
                                  : c.name.toLowerCase().includes(countrySearch.trim().toLowerCase())
                              )
                              .map((c) => (
                                <button
                                  type="button"
                                  key={c.code}
                                  onClick={() => {
                                    setDraft({ ...draft, filter: { ...draft.filter, country: c.name } });
                                    setCountryPickerOpen(false);
                                  }}
                                  className={`w-full text-left rounded-lg px-2.5 py-1.5 text-xs ${
                                    draft.filter.country === c.name
                                      ? 'bg-[#007A87] text-white font-semibold'
                                      : 'hover:bg-[#F4F6F9]'
                                  }`}
                                >
                                  {c.name}
                                </button>
                              ))}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Сортировка чипами — без нативных select */}
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-medium text-[#0F1419]/70">Сортировка выдачи</div>
                      <div className="flex flex-wrap gap-1.5">
                        {(
                          [
                            ['final_score_10', 'Рейтинг'],
                            ['base_price_night_rub', 'Цена'],
                            ['food_score', 'Еда'],
                            ['event_distance_km', 'События'],
                            ['sea_distance_m', 'Ближе к морю'],
                          ] as const
                        ).map(([val, label]) => {
                          const active = (draft.filter.sort_by || 'final_score_10') === val;
                          return (
                            <button
                              type="button"
                              key={val}
                              onClick={() =>
                                setDraft({
                                  ...draft,
                                  filter: { ...draft.filter, sort_by: val },
                                })
                              }
                              className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                                active
                                  ? 'border-[#0F1419] bg-[#0F1419] text-white'
                                  : 'border-[#0F1419]/15 bg-white text-[#0F1419]/75'
                              }`}
                            >
                              {label}
                            </button>
                          );
                        })}
                        {(
                          [
                            ['desc', '↓ По убыванию'],
                            ['asc', '↑ По возрастанию'],
                          ] as const
                        ).map(([dir, label]) => {
                          const active = (draft.filter.sort_dir || 'desc') === dir;
                          return (
                            <button
                              type="button"
                              key={dir}
                              onClick={() =>
                                setDraft({
                                  ...draft,
                                  filter: { ...draft.filter, sort_dir: dir },
                                })
                              }
                              className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                                active
                                  ? 'border-[#007A87] bg-[#007A87] text-white'
                                  : 'border-[#0F1419]/15 bg-[#F4F6F9] text-[#0F1419]/75'
                              }`}
                            >
                              {label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-3 text-xs pt-1">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(draft.filter.no_visa)}
                          onChange={(e) => setDraft({ ...draft, filter: { ...draft.filter, no_visa: e.target.checked } })}
                          className="accent-[#007A87]"
                        />
                        Без визы
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(draft.filter.has_heated_pool)}
                          onChange={(e) => setDraft({ ...draft, filter: { ...draft.filter, has_heated_pool: e.target.checked } })}
                          className="accent-[#007A87]"
                        />
                        Подогрев бассейна
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(draft.filter.near_events)}
                          onChange={(e) => setDraft({ ...draft, filter: { ...draft.filter, near_events: e.target.checked } })}
                          className="accent-[#007A87]"
                        />
                        Рядом с событиями
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Number(draft.filter.min_food_score || 0) >= 9.5}
                          onChange={(e) =>
                            setDraft({
                              ...draft,
                              filter: { ...draft.filter, min_food_score: e.target.checked ? 9.5 : undefined },
                            })
                          }
                          className="accent-[#007A87]"
                        />
                        Еда 9.5+
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Number(draft.filter.min_score || 0) >= 9.0}
                          onChange={(e) =>
                            setDraft({
                              ...draft,
                              filter: { ...draft.filter, min_score: e.target.checked ? 9.0 : undefined },
                            })
                          }
                          className="accent-[#007A87]"
                        />
                        Рейтинг 9.0+
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Number(draft.filter.max_sea_distance_m || 9999) <= 100}
                          onChange={(e) =>
                            setDraft({
                              ...draft,
                              filter: { ...draft.filter, max_sea_distance_m: e.target.checked ? 100 : undefined },
                            })
                          }
                          className="accent-[#007A87]"
                        />
                        Море ≤100м
                      </label>
                    </div>
                  </div>
                </div>

                {/* Правый столбец: живое превью телефона */}
                <div style={{ flex: '1 1 280px', maxWidth: 340, minWidth: 0 }} className="space-y-3 mx-auto">
                  <div className="text-xs font-bold uppercase tracking-wider text-[#0F1419]/60">
                    Live-превью ({editLang.toUpperCase()})
                  </div>
                  <div className="rounded-3xl bg-[#0F1419] text-white overflow-hidden border border-[#0F1419]/20 shadow-xl">
                    <div style={{ position: 'relative', height: 170, overflow: 'hidden' }}>
                      <img
                        src={currentSlide.image_url}
                        alt="Preview"
                        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                      />
                      <div
                        style={{
                          position: 'absolute',
                          inset: 0,
                          background: 'linear-gradient(to bottom, rgba(0,0,0,0.4) 0%, #0F1419 100%)',
                        }}
                      />
                      <span
                        style={{ position: 'absolute', bottom: 10, left: 16 }}
                        className="rounded-full bg-[#D96B27] px-2.5 py-0.5 text-[10px] font-bold uppercase"
                      >
                        {currentSlide.badge[editLang] || currentSlide.badge.ru || 'Бейдж'}
                      </span>
                    </div>
                    <div className="p-4 space-y-2">
                      <div className="text-base font-bold leading-snug">
                        {currentSlide.title[editLang] || currentSlide.title.ru || 'Заголовок'}
                      </div>
                      <div className="text-xs text-white/75">
                        {currentSlide.subtitle[editLang] || currentSlide.subtitle.ru}
                      </div>
                      <ul className="space-y-1 text-[11px] text-white/85 pt-1">
                        {(currentSlide.bullets?.[editLang] ?? []).filter(Boolean).map((b, i) => (
                          <li key={i} className="flex gap-1.5">
                            <span className="text-[#007A87] font-bold">•</span>
                            <span>{b}</span>
                          </li>
                        ))}
                      </ul>
                      <div className="pt-2">
                        <div className="rounded-xl bg-[#007A87] py-2 text-center text-xs font-semibold">
                          {currentSlide.cta_text[editLang] || currentSlide.cta_text.ru || 'Смотреть эти отели'} →
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Фиксированный нижний футер с кнопками действий */}
            <div className="shrink-0 flex items-center justify-end gap-2.5 border-t border-[#0F1419]/10 bg-[#F4F6F9] px-4 py-3 sm:px-6">
              <button
                type="button"
                onClick={() => setDraft(null)}
                className="rounded-xl border border-[#0F1419]/15 bg-white px-4 py-2.5 text-xs font-semibold text-[#0F1419]/80 hover:text-[#0F1419]"
              >
                Отмена
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-[#D96B27] px-5 py-2.5 text-xs sm:text-sm font-semibold text-white hover:bg-[#c25b1d] disabled:opacity-50 transition-colors shadow-sm"
              >
                {saving ? 'Сохранение...' : draft.id ? 'Сохранить изменения' : 'Опубликовать сторис'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

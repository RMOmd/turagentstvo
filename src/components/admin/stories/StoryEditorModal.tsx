'use client';

import React, { useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Check,
  Film,
  Image as ImageIcon,
  Loader2,
  Monitor,
  Search,
  Smartphone,
  Upload,
  X,
} from 'lucide-react';
import {
  STORY_CONTENT_TYPES,
  STORY_CTA_TYPES,
  STORY_STATUSES,
  uploadStoryMediaFile,
} from '@/lib/story-media-client';
import type { LocalizedBulletsMap, LocalizedTextMap } from '@/types/admin';
import type {
  CollectionRecord,
  HighlightRecord,
  StoriesModuleSettings,
  StoryContentType,
  StoryCtaType,
  StoryItemRecord,
  StoryMediaRecord,
  StoryMediaType,
  StoryStatus,
  StoryTextPosition,
} from '@/types/stories';
import type { CountryInfo, Hotel, HotelSearchParams } from '@/types/travel';

interface Props {
  initialStory: StoryItemRecord | null;
  highlights: HighlightRecord[];
  collections: CollectionRecord[];
  mediaLibrary: StoryMediaRecord[];
  countries: CountryInfo[];
  settings: StoriesModuleSettings;
  canPublish: boolean;
  onClose: () => void;
  onSaved: () => Promise<void>;
}

interface StoryDraft {
  id?: number;
  slug: string;
  internal_name: string;
  title: LocalizedTextMap;
  subtitle: LocalizedTextMap;
  description: LocalizedTextMap;
  caption: LocalizedTextMap;
  badge: LocalizedTextMap;
  bullets: LocalizedBulletsMap;
  content_type: StoryContentType;
  media_type: StoryMediaType;
  media_id: number | null;
  media_url: string;
  poster_url: string;
  alt_text: LocalizedTextMap;
  focal_point_x: number;
  focal_point_y: number;
  text_position: StoryTextPosition;
  status: StoryStatus;
  show_in_active_feed: boolean;
  active_from: string;
  active_until: string;
  timezone: string;
  priority: number;
  photo_duration_seconds: number;
  hotel_id: number | null;
  linked_hotel_label: string;
  country_code: string;
  resort_city: string;
  region: string;
  offer_title: LocalizedTextMap;
  offer_price: string;
  offer_currency: 'MDL' | 'USD' | 'EUR';
  offer_date_from: string;
  offer_date_to: string;
  offer_nights: string;
  offer_guests: string;
  offer_board: string;
  offer_valid_from: string;
  offer_valid_until: string;
  offer_url: string;
  cta_type: StoryCtaType;
  cta_label: LocalizedTextMap;
  cta_url: string;
  filter: Partial<HotelSearchParams>;
  highlight_ids: number[];
  collection_ids: number[];
}

function buildInitialDraft(story: StoryItemRecord | null, defaultDuration: number): StoryDraft {
  if (!story) {
    return {
      slug: '',
      internal_name: '',
      title: { ru: '', ro: '', en: '' },
      subtitle: { ru: '', ro: '', en: '' },
      description: { ru: '', ro: '', en: '' },
      caption: { ru: '', ro: '', en: '' },
      badge: { ru: '', ro: '', en: '' },
      bullets: { ru: [], ro: [], en: [] },
      content_type: 'general',
      media_type: 'image',
      media_id: null,
      media_url: '',
      poster_url: '',
      alt_text: { ru: '', ro: '', en: '' },
      focal_point_x: 50,
      focal_point_y: 50,
      text_position: 'bottom',
      status: 'draft',
      show_in_active_feed: true,
      active_from: new Date().toISOString().slice(0, 10),
      active_until: '',
      timezone: 'Europe/Chisinau',
      priority: 50,
      photo_duration_seconds: defaultDuration,
      hotel_id: null,
      linked_hotel_label: '',
      country_code: '',
      resort_city: '',
      region: '',
      offer_title: { ru: '', ro: '', en: '' },
      offer_price: '',
      offer_currency: 'EUR',
      offer_date_from: '',
      offer_date_to: '',
      offer_nights: '7',
      offer_guests: '2',
      offer_board: 'AI',
      offer_valid_from: '',
      offer_valid_until: '',
      offer_url: '',
      cta_type: 'none',
      cta_label: { ru: 'Подробнее', ro: 'Detalii', en: 'Details' },
      cta_url: '',
      filter: {},
      highlight_ids: [],
      collection_ids: [],
    };
  }
  return {
    id: story.id,
    slug: story.slug,
    internal_name: story.internal_name,
    title: { ...story.title },
    subtitle: { ...story.subtitle },
    description: { ...story.description },
    caption: { ...story.caption },
    badge: { ...story.badge },
    bullets: {
      ru: [...(story.bullets.ru ?? [])],
      ro: [...(story.bullets.ro ?? [])],
      en: [...(story.bullets.en ?? [])],
    },
    content_type: story.content_type,
    media_type: story.media_type,
    media_id: story.media_id,
    media_url: story.media_url,
    poster_url: story.poster_url || '',
    alt_text: { ...story.alt_text },
    focal_point_x: story.focal_point_x,
    focal_point_y: story.focal_point_y,
    text_position: story.text_position,
    status: story.status,
    show_in_active_feed: story.show_in_active_feed === 1,
    active_from: story.active_from ? story.active_from.slice(0, 10) : '',
    active_until: story.active_until ? story.active_until.slice(0, 10) : '',
    timezone: story.timezone || 'Europe/Chisinau',
    priority: story.priority,
    photo_duration_seconds: story.photo_duration_seconds,
    hotel_id: story.hotel_id,
    linked_hotel_label: story.linked_hotel
      ? `${story.linked_hotel.name} (${story.linked_hotel.country}, ${story.linked_hotel.city})`
      : story.hotel_id
        ? `Hotel #${story.hotel_id}`
        : '',
    country_code: story.country_code || '',
    resort_city: story.resort_city || '',
    region: story.region || '',
    offer_title: story.offer_title ? { ...story.offer_title } : { ru: '', ro: '', en: '' },
    offer_price: story.offer_price != null ? String(story.offer_price) : '',
    offer_currency: story.offer_currency || 'EUR',
    offer_date_from: story.offer_date_from ? story.offer_date_from.slice(0, 10) : '',
    offer_date_to: story.offer_date_to ? story.offer_date_to.slice(0, 10) : '',
    offer_nights: story.offer_nights != null ? String(story.offer_nights) : '',
    offer_guests: story.offer_guests != null ? String(story.offer_guests) : '',
    offer_board: story.offer_board || '',
    offer_valid_from: story.offer_valid_from ? story.offer_valid_from.slice(0, 10) : '',
    offer_valid_until: story.offer_valid_until ? story.offer_valid_until.slice(0, 10) : '',
    offer_url: story.offer_url || '',
    cta_type: story.cta_type,
    cta_label: { ...story.cta_label },
    cta_url: story.cta_url || '',
    filter: { ...story.filter },
    highlight_ids: [...story.highlight_ids],
    collection_ids: [...story.collection_ids],
  };
}

export default function StoryEditorModal({
  initialStory,
  highlights,
  collections,
  mediaLibrary,
  countries,
  settings,
  canPublish,
  onClose,
  onSaved,
}: Props) {
  const [draft, setDraft] = useState<StoryDraft>(() =>
    buildInitialDraft(initialStory, settings.default_photo_duration)
  );
  const [editLang, setEditLang] = useState<'ru' | 'ro' | 'en'>('ru');
  const [previewDevice, setPreviewDevice] = useState<'mobile' | 'desktop'>('mobile');
  const [showMediaPicker, setShowMediaPicker] = useState(false);
  const [hotelQuery, setHotelQuery] = useState('');
  const [hotelResults, setHotelResults] = useState<Hotel[]>([]);
  const [searchingHotels, setSearchingHotels] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleUploadMedia(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const up = await uploadStoryMediaFile(file);
      setDraft((prev) => ({
        ...prev,
        media_id: up.media.id,
        media_type: up.media.media_type,
        media_url: up.url,
        poster_url: up.poster_url || prev.poster_url,
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось загрузить файл');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  async function handleUploadPoster(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const up = await uploadStoryMediaFile(file);
      setDraft((prev) => ({ ...prev, poster_url: up.url }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка загрузки постера');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  async function handleSearchHotels() {
    if (!hotelQuery.trim()) return;
    setSearchingHotels(true);
    try {
      const res = await fetch(`/api/hotels?q=${encodeURIComponent(hotelQuery.trim())}&limit=12`);
      const data = (await res.json()) as { hotels?: Hotel[] };
      setHotelResults(data.hotels ?? []);
    } finally {
      setSearchingHotels(false);
    }
  }

  function toggleMembership(listKey: 'highlight_ids' | 'collection_ids', id: number) {
    setDraft((prev) => {
      const has = prev[listKey].includes(id);
      return {
        ...prev,
        [listKey]: has ? prev[listKey].filter((x) => x !== id) : [...prev[listKey], id],
      };
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!draft.media_url.trim()) {
      setError('Добавьте изображение или видео MP4 для Story.');
      return;
    }
    if (!draft.title.ru.trim()) {
      setError('Заполните обязательный заголовок на русском языке (RU).');
      return;
    }
    setSaving(true);
    try {
      const hasOffer =
        draft.content_type === 'promotion' ||
        draft.content_type === 'hot_deal' ||
        draft.offer_price.trim() !== '' ||
        draft.offer_title.ru.trim() !== '';

      const payload = {
        slug: draft.slug || undefined,
        internal_name: draft.internal_name || draft.title.ru,
        title: draft.title,
        subtitle: draft.subtitle,
        description: draft.description,
        caption: draft.caption,
        badge: draft.badge,
        bullets: draft.bullets,
        content_type: draft.content_type,
        media_type: draft.media_type,
        media_id: draft.media_id,
        media_url: draft.media_url,
        poster_url: draft.poster_url || null,
        text_position: draft.text_position,
        status: canPublish ? draft.status : 'draft',
        show_in_active_feed: draft.show_in_active_feed,
        active_from: draft.active_from || null,
        active_until: draft.active_until || null,
        timezone: draft.timezone || 'Europe/Chisinau',
        priority: draft.priority,
        photo_duration_seconds: draft.photo_duration_seconds,
        hotel_id: draft.hotel_id,
        country_code: draft.country_code || null,
        resort_city: draft.resort_city || null,
        region: draft.region || null,
        offer_title: hasOffer ? draft.offer_title : null,
        offer_price: draft.offer_price.trim() ? Number(draft.offer_price) : null,
        offer_currency: draft.offer_price.trim() ? draft.offer_currency : null,
        offer_date_from: draft.offer_date_from || null,
        offer_date_to: draft.offer_date_to || null,
        offer_nights: draft.offer_nights.trim() ? Number(draft.offer_nights) : null,
        offer_guests: draft.offer_guests.trim() ? Number(draft.offer_guests) : null,
        offer_board: draft.offer_board || null,
        offer_valid_from: draft.offer_valid_from || null,
        offer_valid_until: draft.offer_valid_until || null,
        offer_url: draft.offer_url || null,
        cta_type: draft.cta_type,
        cta_label: draft.cta_label,
        cta_url: draft.cta_url || null,
        filter: draft.filter,
        highlight_ids: draft.highlight_ids,
        collection_ids: draft.collection_ids,
      };

      const url = draft.id ? `/api/admin/stories/items/${draft.id}` : '/api/admin/stories/items';
      const method = draft.id ? 'PATCH' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error || 'Не удалось сохранить Story');
        return;
      }
      await onSaved();
      onClose();
    } finally {
      setSaving(false);
    }
  }

  const titleWarning = draft.title[editLang].length > 45;
  const descWarning = draft.description[editLang].length > 140;
  const previewTitle = draft.title[editLang] || draft.title.ru || 'Заголовок Story';
  const previewSub = draft.subtitle[editLang] || draft.subtitle.ru;
  const previewDesc = draft.description[editLang] || draft.description.ru;
  const previewBadge = draft.badge[editLang] || draft.badge.ru;
  const previewCta = draft.cta_label[editLang] || draft.cta_label.ru || 'Подробнее';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-2 sm:p-5 overflow-y-auto">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-6xl max-h-[94vh] overflow-y-auto rounded-3xl bg-[#F4F6F9] shadow-2xl border border-white/20 flex flex-col"
      >
        {/* Шапка модалки */}
        <div className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 bg-white border-b border-[#0F1419]/10 px-6 py-4">
          <div>
            <h2 className="text-base font-bold text-[#0F1419]">
              {draft.id ? `Редактирование Story #${draft.id}` : 'Создание новой Travel Story'}
            </h2>
            <p className="text-xs text-[#0F1419]/55">
              Независимая публикация: можно добавить в активную ленту, в 0 или несколько Highlights / Collections.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-full border border-[#0F1419]/15 bg-[#F4F6F9] p-0.5 text-xs font-bold">
              {(['ru', 'ro', 'en'] as const).map((l) => (
                <button
                  key={l}
                  type="button"
                  onClick={() => setEditLang(l)}
                  className={`rounded-full px-3 py-1 uppercase transition-colors ${
                    editLang === l ? 'bg-[#0F1419] text-white' : 'text-[#0F1419]/65'
                  }`}
                >
                  {l}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-full p-2 text-[#0F1419]/60 hover:bg-[#0F1419]/10"
              aria-label="Закрыть"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {error && (
          <div className="mx-6 mt-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
            {error}
          </div>
        )}

        <div className="grid gap-5 p-6 lg:grid-cols-[1fr_340px] items-start">
          {/* Левая часть: 7 секций конфигурации A..G */}
          <div className="space-y-5">
            {/* A. Основная информация */}
            <section className="rounded-3xl bg-white border border-[#0F1419]/10 p-5 space-y-3.5 shadow-sm">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#007A87]">
                  A. Основная информация ({editLang.toUpperCase()})
                </h3>
                <span className="text-[11px] text-[#0F1419]/45">Переключайте RU / RO / EN вверху</span>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[11px] font-semibold text-[#0F1419]/70 mb-1">Тип контента</label>
                  <select
                    value={draft.content_type}
                    onChange={(e) => setDraft({ ...draft, content_type: e.target.value as StoryContentType })}
                    className="w-full rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs bg-white"
                  >
                    {STORY_CONTENT_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>{t.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0F1419]/70 mb-1">Внутреннее имя (для админки)</label>
                  <input
                    type="text"
                    value={draft.internal_name}
                    onChange={(e) => setDraft({ ...draft, internal_name: e.target.value })}
                    placeholder="Напр. Rixos Sungate промо"
                    className="w-full rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-semibold text-[#0F1419]/70">
                      Заголовок ({editLang.toUpperCase()}) *
                    </label>
                    <span className={`text-[10px] ${titleWarning ? 'text-[#D96B27] font-bold' : 'text-[#0F1419]/45'}`}>
                      {draft.title[editLang].length}/45
                    </span>
                  </div>
                  <input
                    type="text"
                    value={draft.title[editLang]}
                    onChange={(e) =>
                      setDraft({ ...draft, title: { ...draft.title, [editLang]: e.target.value } })
                    }
                    className="w-full rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs"
                  />
                  {titleWarning && (
                    <p className="mt-1 flex items-center gap-1 text-[10px] text-[#D96B27]">
                      <AlertTriangle className="h-3 w-3" /> Длинный заголовок может переноситься на 3 строки
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[#0F1419]/70 mb-1">
                    Короткий бейдж ({editLang.toUpperCase()})
                  </label>
                  <input
                    type="text"
                    value={draft.badge[editLang]}
                    onChange={(e) =>
                      setDraft({ ...draft, badge: { ...draft.badge, [editLang]: e.target.value } })
                    }
                    placeholder="Горящий RMO / Новинка"
                    className="w-full rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#0F1419]/70 mb-1">
                  Подзаголовок ({editLang.toUpperCase()})
                </label>
                <input
                  type="text"
                  value={draft.subtitle[editLang]}
                  onChange={(e) =>
                    setDraft({ ...draft, subtitle: { ...draft.subtitle, [editLang]: e.target.value } })
                  }
                  className="w-full rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-semibold text-[#0F1419]/70">
                      Описание ({editLang.toUpperCase()})
                    </label>
                    <span className={`text-[10px] ${descWarning ? 'text-[#D96B27] font-bold' : 'text-[#0F1419]/45'}`}>
                      {draft.description[editLang].length}/140
                    </span>
                  </div>
                  <textarea
                    rows={3}
                    value={draft.description[editLang]}
                    onChange={(e) =>
                      setDraft({ ...draft, description: { ...draft.description, [editLang]: e.target.value } })
                    }
                    className="w-full rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0F1419]/70 mb-1">
                    Пункты списка ({editLang.toUpperCase()}, по 1 на строке)
                  </label>
                  <textarea
                    rows={3}
                    value={(draft.bullets[editLang] ?? []).join('\n')}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        bullets: {
                          ...draft.bullets,
                          [editLang]: e.target.value.split('\n').map((s) => s.trim()).filter(Boolean),
                        },
                      })
                    }
                    className="w-full rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs"
                  />
                </div>
              </div>
            </section>

            {/* B. Медиа и обложка */}
            <section className="rounded-3xl bg-white border border-[#0F1419]/10 p-5 space-y-3.5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#007A87]">B. Медиа и отображение</h3>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowMediaPicker(!showMediaPicker)}
                    className="rounded-full border border-[#0F1419]/15 px-3 py-1 text-[11px] font-semibold text-[#0F1419] hover:border-[#007A87]"
                  >
                    Выбрать из медиабиблиотеки ({mediaLibrary.length})
                  </button>
                  <label className="inline-flex items-center gap-1 rounded-full bg-[#007A87] px-3 py-1 text-[11px] font-semibold text-white cursor-pointer">
                    {uploading ? <Loader2 className="h-3 w-3 animate-spin" /> : <Upload className="h-3 w-3" />}
                    Загрузить фото / MP4
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif,video/mp4"
                      className="hidden"
                      onChange={handleUploadMedia}
                    />
                  </label>
                </div>
              </div>

              {showMediaPicker && (
                <div className="max-h-48 overflow-y-auto rounded-2xl border border-[#0F1419]/15 bg-[#F4F6F9] p-2.5 grid grid-cols-4 sm:grid-cols-6 gap-2">
                  {mediaLibrary.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setDraft({
                          ...draft,
                          media_id: m.id,
                          media_type: m.media_type,
                          media_url: m.media_url,
                          poster_url: m.poster_url || draft.poster_url,
                        });
                        setShowMediaPicker(false);
                      }}
                      className={`relative h-20 rounded-xl overflow-hidden border-2 ${
                        draft.media_url === m.media_url ? 'border-[#007A87]' : 'border-transparent'
                      }`}
                    >
                      {m.media_type === 'video' ? (
                        m.poster_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={m.poster_url} alt="" className="h-full w-full object-cover" />
                        ) : (
                          <div className="h-full w-full bg-[#0F1419] flex items-center justify-center text-white">
                            <Film className="h-4 w-4" />
                          </div>
                        )
                      ) : (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={m.media_url} alt="" className="h-full w-full object-cover" />
                      )}
                    </button>
                  ))}
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-[#0F1419]/70 mb-1">URL медиафайла *</label>
                  <input
                    type="text"
                    value={draft.media_url}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDraft({
                        ...draft,
                        media_url: val,
                        media_id: null,
                        media_type: val.toLowerCase().endsWith('.mp4') ? 'video' : draft.media_type,
                      });
                    }}
                    placeholder="/uploads/stories/... или https://..."
                    className="w-full rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0F1419]/70 mb-1">Тип медиа</label>
                  <select
                    value={draft.media_type}
                    onChange={(e) => setDraft({ ...draft, media_type: e.target.value as StoryMediaType })}
                    className="w-full rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs bg-white"
                  >
                    <option value="image">Фото (JPG/PNG/WEBP/GIF)</option>
                    <option value="video">Видео MP4 (H.264)</option>
                  </select>
                </div>
              </div>

              {draft.media_type === 'video' && (
                <div className="grid gap-3 sm:grid-cols-3 items-end">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-[#0F1419]/70 mb-1">Постер для видео (обложка до загрузки)</label>
                    <input
                      type="text"
                      value={draft.poster_url}
                      onChange={(e) => setDraft({ ...draft, poster_url: e.target.value })}
                      placeholder="Генерируется автоматически из 1-го кадра MP4 или загрузите вручную"
                      className="w-full rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs"
                    />
                  </div>
                  <label className="inline-flex items-center justify-center gap-1 rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs font-semibold cursor-pointer hover:border-[#007A87]">
                    <ImageIcon className="h-3.5 w-3.5" />
                    Загрузить постер
                    <input type="file" accept="image/*" className="hidden" onChange={handleUploadPoster} />
                  </label>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#0F1419]/70 mb-1">Позиция текста</label>
                  <select
                    value={draft.text_position}
                    onChange={(e) => setDraft({ ...draft, text_position: e.target.value as StoryTextPosition })}
                    className="w-full rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs bg-white"
                  >
                    <option value="bottom">Снизу (стандарт)</option>
                    <option value="center">По центру</option>
                    <option value="top">Сверху</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0F1419]/70 mb-1">Показ фото (сек)</label>
                  <input
                    type="number"
                    min={3}
                    max={20}
                    value={draft.photo_duration_seconds}
                    onChange={(e) => setDraft({ ...draft, photo_duration_seconds: Number(e.target.value) })}
                    className="w-full rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0F1419]/70 mb-1">Alt-текст ({editLang.toUpperCase()})</label>
                  <input
                    type="text"
                    value={draft.alt_text[editLang]}
                    onChange={(e) =>
                      setDraft({ ...draft, alt_text: { ...draft.alt_text, [editLang]: e.target.value } })
                    }
                    className="w-full rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs"
                  />
                </div>
              </div>
            </section>

            {/* C. Публикация и расписание */}
            <section className="rounded-3xl bg-white border border-[#0F1419]/10 p-5 space-y-3.5 shadow-sm">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#007A87]">C. Публикация и активная лента</h3>
              <div className="grid gap-3 sm:grid-cols-4">
                <div>
                  <label className="block text-[11px] font-semibold text-[#0F1419]/70 mb-1">Статус</label>
                  <select
                    value={draft.status}
                    disabled={!canPublish}
                    onChange={(e) => setDraft({ ...draft, status: e.target.value as StoryStatus })}
                    className="w-full rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs bg-white disabled:opacity-50"
                  >
                    {STORY_STATUSES.map((s) => (
                      <option key={s.value} value={s.value}>{s.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0F1419]/70 mb-1">Начало показа</label>
                  <input
                    type="date"
                    value={draft.active_from}
                    onChange={(e) => setDraft({ ...draft, active_from: e.target.value })}
                    className="w-full rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0F1419]/70 mb-1">Окончание (лента)</label>
                  <input
                    type="date"
                    value={draft.active_until}
                    onChange={(e) => setDraft({ ...draft, active_until: e.target.value })}
                    className="w-full rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0F1419]/70 mb-1">Приоритет</label>
                  <input
                    type="number"
                    value={draft.priority}
                    onChange={(e) => setDraft({ ...draft, priority: Number(e.target.value) })}
                    className="w-full rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs"
                  />
                </div>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#0F1419] cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.show_in_active_feed}
                  onChange={(e) => setDraft({ ...draft, show_in_active_feed: e.target.checked })}
                  className="h-4 w-4 accent-[#007A87]"
                />
                Показывать в активной временной ленте (после окончания даты Story останется только в Highlights)
              </label>
            </section>

            {/* D. Привязка к Highlights и Collections */}
            <section className="rounded-3xl bg-white border border-[#0F1419]/10 p-5 space-y-3.5 shadow-sm">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#007A87]">D. Привязка к Highlights и Collections</h3>
              <p className="text-[11px] text-[#0F1419]/55">
                Можно оставить всё невыбранным для самостоятельной Story в активной ленте, либо привязать к нескольким папкам сразу.
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <p className="text-[11px] font-bold text-[#0F1419] mb-1.5">Highlights</p>
                  <div className="flex flex-wrap gap-1.5">
                    {highlights.map((h) => {
                      const active = draft.highlight_ids.includes(h.id);
                      return (
                        <button
                          key={h.id}
                          type="button"
                          onClick={() => toggleMembership('highlight_ids', h.id)}
                          className={`rounded-full px-3 py-1 text-[11px] font-semibold border transition-colors ${
                            active
                              ? 'bg-[#007A87] text-white border-[#007A87]'
                              : 'bg-white text-[#0F1419]/75 border-[#0F1419]/15 hover:border-[#007A87]'
                          }`}
                        >
                          {h.title.ru}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div>
                  <p className="text-[11px] font-bold text-[#0F1419] mb-1.5">Collections (серии)</p>
                  {collections.length === 0 ? (
                    <p className="text-[11px] text-[#0F1419]/45">Пока нет созданных Collections</p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {collections.map((c) => {
                        const active = draft.collection_ids.includes(c.id);
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => toggleMembership('collection_ids', c.id)}
                            className={`rounded-full px-3 py-1 text-[11px] font-semibold border transition-colors ${
                              active
                                ? 'bg-[#0F1419] text-white border-[#0F1419]'
                                : 'bg-white text-[#0F1419]/75 border-[#0F1419]/15 hover:border-[#0F1419]'
                            }`}
                          >
                            {c.title.ru}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* E. Привязка к объекту сайта */}
            <section className="rounded-3xl bg-white border border-[#0F1419]/10 p-5 space-y-3.5 shadow-sm">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#007A87]">E. Привязка к отелю, стране и поиску</h3>
              <div className="space-y-2">
                <label className="block text-[11px] font-semibold text-[#0F1419]/70">Связанный отель (опционально)</label>
                {draft.hotel_id ? (
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-[#007A87]/30 bg-[#007A87]/5 px-3 py-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-[#0F1419]">
                      <Building2 className="h-3.5 w-3.5 text-[#007A87]" />
                      {draft.linked_hotel_label} (ID #{draft.hotel_id})
                    </span>
                    <button
                      type="button"
                      onClick={() => setDraft({ ...draft, hotel_id: null, linked_hotel_label: '' })}
                      className="text-[11px] font-semibold text-rose-600 hover:underline"
                    >
                      Отвязать
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="flex gap-2">
                      <div className="relative flex-1">
                        <Search className="h-3.5 w-3.5 text-[#0F1419]/40 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={hotelQuery}
                          onChange={(e) => setHotelQuery(e.target.value)}
                          placeholder="Поиск отеля по названию или курорту..."
                          className="w-full rounded-xl border border-[#0F1419]/15 pl-8 pr-3 py-2 text-xs"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={handleSearchHotels}
                        disabled={searchingHotels}
                        className="rounded-xl bg-[#0F1419] px-4 py-2 text-xs font-semibold text-white"
                      >
                        {searchingHotels ? '...' : 'Найти'}
                      </button>
                    </div>
                    {hotelResults.length > 0 && (
                      <div className="max-h-36 overflow-y-auto rounded-xl border border-[#0F1419]/15 divide-y divide-[#0F1419]/10">
                        {hotelResults.map((h) => (
                          <button
                            key={h.id}
                            type="button"
                            onClick={() => {
                              setDraft({
                                ...draft,
                                hotel_id: h.id,
                                linked_hotel_label: `${h.name} (${h.country}, ${h.city})`,
                                country_code: draft.country_code || h.country_code,
                                resort_city: draft.resort_city || h.city,
                              });
                              setHotelResults([]);
                            }}
                            className="w-full text-left px-3 py-2 text-xs hover:bg-[#007A87]/10 flex items-center justify-between"
                          >
                            <span className="font-semibold text-[#0F1419]">{h.name}</span>
                            <span className="text-[11px] text-[#0F1419]/55">{h.country}, {h.city} · ★{h.stars}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#0F1419]/70 mb-1">Код страны / Направление</label>
                  <select
                    value={draft.country_code}
                    onChange={(e) => {
                      const code = e.target.value;
                      const found = countries.find((c) => c.code === code);
                      setDraft({
                        ...draft,
                        country_code: code,
                        filter: found ? { ...draft.filter, country: found.name } : draft.filter,
                      });
                    }}
                    className="w-full rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs bg-white"
                  >
                    <option value="">Любая страна</option>
                    {countries.map((c) => (
                      <option key={c.code} value={c.code}>{c.name} ({c.code})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0F1419]/70 mb-1">Курорт / Город</label>
                  <input
                    type="text"
                    value={draft.resort_city}
                    onChange={(e) => setDraft({ ...draft, resort_city: e.target.value })}
                    placeholder="Кемер / Белек / Шарм"
                    className="w-full rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0F1419]/70 mb-1">Фильтр для «Смотреть туры»</label>
                  <div className="flex flex-wrap gap-1.5 pt-1 text-[11px]">
                    <label className="inline-flex items-center gap-1">
                      <input
                        type="checkbox"
                        checked={Boolean(draft.filter.no_visa)}
                        onChange={(e) => setDraft({ ...draft, filter: { ...draft.filter, no_visa: e.target.checked } })}
                      />
                      Без визы
                    </label>
                    <label className="inline-flex items-center gap-1">
                      <input
                        type="checkbox"
                        checked={Boolean(draft.filter.has_heated_pool)}
                        onChange={(e) => setDraft({ ...draft, filter: { ...draft.filter, has_heated_pool: e.target.checked } })}
                      />
                      Подогрев
                    </label>
                  </div>
                </div>
              </div>
            </section>

            {/* F. Коммерческое предложение */}
            <section className="rounded-3xl bg-white border border-[#0F1419]/10 p-5 space-y-3.5 shadow-sm">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#007A87]">F. Коммерческое предложение (тур / акция)</h3>
              <div className="grid gap-3 sm:grid-cols-4">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-[#0F1419]/70 mb-1">Заголовок оффера ({editLang.toUpperCase()})</label>
                  <input
                    type="text"
                    value={draft.offer_title[editLang]}
                    onChange={(e) =>
                      setDraft({ ...draft, offer_title: { ...draft.offer_title, [editLang]: e.target.value } })
                    }
                    placeholder="Вылет из RMO · 7 ночей · UAI"
                    className="w-full rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0F1419]/70 mb-1">Стоимость за тур</label>
                  <input
                    type="number"
                    min={0}
                    value={draft.offer_price}
                    onChange={(e) => setDraft({ ...draft, offer_price: e.target.value })}
                    placeholder="890"
                    className="w-full rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0F1419]/70 mb-1">Валюта</label>
                  <select
                    value={draft.offer_currency}
                    onChange={(e) => setDraft({ ...draft, offer_currency: e.target.value as 'MDL' | 'USD' | 'EUR' })}
                    className="w-full rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs bg-white"
                  >
                    <option value="EUR">€ (EUR)</option>
                    <option value="USD">$ (USD)</option>
                    <option value="MDL">MDL</option>
                  </select>
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-5">
                <div>
                  <label className="block text-[11px] font-semibold text-[#0F1419]/70 mb-1">Ночей</label>
                  <input
                    type="number"
                    min={1}
                    value={draft.offer_nights}
                    onChange={(e) => setDraft({ ...draft, offer_nights: e.target.value })}
                    className="w-full rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0F1419]/70 mb-1">Гостей</label>
                  <input
                    type="number"
                    min={1}
                    value={draft.offer_guests}
                    onChange={(e) => setDraft({ ...draft, offer_guests: e.target.value })}
                    className="w-full rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0F1419]/70 mb-1">Питание</label>
                  <input
                    type="text"
                    value={draft.offer_board}
                    onChange={(e) => setDraft({ ...draft, offer_board: e.target.value })}
                    placeholder="UAI / AI / BB"
                    className="w-full rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0F1419]/70 mb-1">Акция с</label>
                  <input
                    type="date"
                    value={draft.offer_valid_from}
                    onChange={(e) => setDraft({ ...draft, offer_valid_from: e.target.value })}
                    className="w-full rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0F1419]/70 mb-1">Акция до</label>
                  <input
                    type="date"
                    value={draft.offer_valid_until}
                    onChange={(e) => setDraft({ ...draft, offer_valid_until: e.target.value })}
                    className="w-full rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs"
                  />
                </div>
              </div>
            </section>

            {/* G. CTA кнопка */}
            <section className="rounded-3xl bg-white border border-[#0F1419]/10 p-5 space-y-3.5 shadow-sm">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#007A87]">G. CTA-кнопка действия</h3>
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#0F1419]/70 mb-1">Тип действия</label>
                  <select
                    value={draft.cta_type}
                    onChange={(e) => setDraft({ ...draft, cta_type: e.target.value as StoryCtaType })}
                    className="w-full rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs bg-white"
                  >
                    {STORY_CTA_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>{t.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0F1419]/70 mb-1">Текст кнопки ({editLang.toUpperCase()})</label>
                  <input
                    type="text"
                    value={draft.cta_label[editLang]}
                    onChange={(e) =>
                      setDraft({ ...draft, cta_label: { ...draft.cta_label, [editLang]: e.target.value } })
                    }
                    className="w-full rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#0F1419]/70 mb-1">URL (HTTPS или /путь)</label>
                  <input
                    type="text"
                    value={draft.cta_url}
                    onChange={(e) => setDraft({ ...draft, cta_url: e.target.value })}
                    placeholder="https://..."
                    className="w-full rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs"
                  />
                </div>
              </div>
            </section>
          </div>

          {/* Правая колонка H: Live Preview */}
          <div className="lg:sticky lg:top-20 space-y-3">
            <div className="flex items-center justify-between rounded-2xl bg-white border border-[#0F1419]/10 px-4 py-2.5">
              <span className="text-xs font-bold text-[#0F1419]">H. Live Preview ({editLang.toUpperCase()})</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setPreviewDevice('mobile')}
                  className={`rounded-lg p-1.5 ${previewDevice === 'mobile' ? 'bg-[#0F1419] text-white' : 'text-[#0F1419]/50'}`}
                  title="Mobile 9:16"
                >
                  <Smartphone className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewDevice('desktop')}
                  className={`rounded-lg p-1.5 ${previewDevice === 'desktop' ? 'bg-[#0F1419] text-white' : 'text-[#0F1419]/50'}`}
                  title="Desktop card"
                >
                  <Monitor className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div
              className={`relative mx-auto overflow-hidden rounded-3xl bg-[#0F1419] text-white shadow-xl border-4 border-[#0F1419] ${
                previewDevice === 'mobile' ? 'w-full max-w-[300px] aspect-[9/16]' : 'w-full aspect-[3/4]'
              }`}
            >
              {draft.media_url ? (
                draft.media_type === 'video' ? (
                  <video
                    src={draft.media_url}
                    poster={draft.poster_url || undefined}
                    muted
                    loop
                    playsInline
                    autoPlay
                    className="absolute inset-0 h-full w-full object-cover"
                  />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={draft.media_url} alt="" className="absolute inset-0 h-full w-full object-cover" />
                )
              ) : (
                <div className="absolute inset-0 flex items-center justify-center text-white/35 text-xs">
                  Загрузите фото или MP4
                </div>
              )}

              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-black/45" />

              {/* Прогрессбар */}
              <div className="relative z-10 px-3 pt-3">
                <div className="h-0.5 rounded-full bg-white/30 overflow-hidden">
                  <div className="h-full w-2/3 bg-white rounded-full" />
                </div>
              </div>

              {/* Контент по позиции */}
              <div
                className={`absolute inset-x-0 p-4 flex flex-col gap-2 ${
                  draft.text_position === 'top'
                    ? 'top-8'
                    : draft.text_position === 'center'
                      ? 'top-1/2 -translate-y-1/2'
                      : 'bottom-0 pb-5'
                }`}
              >
                {previewBadge && (
                  <span className="self-start rounded-full bg-[#D96B27] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider">
                    {previewBadge}
                  </span>
                )}
                <h4 className="text-lg font-bold leading-snug">{previewTitle}</h4>
                {previewSub && <p className="text-xs text-white/85">{previewSub}</p>}
                {previewDesc && <p className="text-[11px] text-white/75 line-clamp-3">{previewDesc}</p>}

                {draft.offer_price && (
                  <div className="rounded-xl bg-white/15 backdrop-blur-md px-3 py-2 border border-white/15 text-xs">
                    <span className="font-bold text-[#F6D365]">
                      от {draft.offer_price} {draft.offer_currency}
                    </span>
                    {draft.offer_nights && <span className="text-white/80"> · {draft.offer_nights} н.</span>}
                    {draft.offer_board && <span className="text-white/80"> · {draft.offer_board}</span>}
                  </div>
                )}

                {draft.cta_type !== 'none' && (
                  <div className="mt-1 rounded-full bg-white text-[#0F1419] py-2.5 px-4 text-center text-xs font-bold shadow">
                    {previewCta}
                  </div>
                )}
              </div>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#0F1419] py-3 text-xs font-bold text-white hover:bg-[#007A87] transition-colors disabled:opacity-50 shadow-lg"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
              {draft.id ? 'Сохранить изменения' : 'Создать Story'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

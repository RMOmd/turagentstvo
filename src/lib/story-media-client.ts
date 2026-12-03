'use client';

import type {
  CollectionStatus,
  HighlightStatus,
  StoryContentType,
  StoryCtaType,
  StoryMediaRecord,
  StoryStatus,
} from '@/types/stories';

export const STORY_CONTENT_TYPES: Array<{ value: StoryContentType; label: string }> = [
  { value: 'general', label: 'Общая история' },
  { value: 'hotel', label: 'Отель' },
  { value: 'destination', label: 'Страна / направление' },
  { value: 'resort', label: 'Курорт' },
  { value: 'promotion', label: 'Спецпредложение / Акция' },
  { value: 'hot_deal', label: 'Горящий тур' },
  { value: 'recommendation', label: 'Рекомендация' },
  { value: 'review', label: 'Отзыв путешественника' },
  { value: 'guide', label: 'Советы / Памятка' },
  { value: 'seasonal', label: 'Сезонный обзор' },
];

export const STORY_STATUSES: Array<{ value: StoryStatus; label: string; badgeClass: string }> = [
  { value: 'published', label: 'Опубликовано', badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  { value: 'scheduled', label: 'Запланировано', badgeClass: 'bg-sky-100 text-sky-800 border-sky-200' },
  { value: 'draft', label: 'Черновик', badgeClass: 'bg-slate-100 text-slate-700 border-slate-200' },
  { value: 'expired', label: 'Истекло (лента)', badgeClass: 'bg-amber-100 text-amber-800 border-amber-200' },
  { value: 'archived', label: 'Архив', badgeClass: 'bg-rose-100 text-rose-800 border-rose-200' },
];

export const FOLDER_STATUSES: Array<{ value: HighlightStatus | CollectionStatus; label: string; badgeClass: string }> = [
  { value: 'published', label: 'Опубликовано', badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  { value: 'hidden', label: 'Скрыто', badgeClass: 'bg-amber-100 text-amber-800 border-amber-200' },
  { value: 'draft', label: 'Черновик', badgeClass: 'bg-slate-100 text-slate-700 border-slate-200' },
  { value: 'archived', label: 'Архив', badgeClass: 'bg-rose-100 text-rose-800 border-rose-200' },
];

export const STORY_CTA_TYPES: Array<{ value: StoryCtaType; label: string }> = [
  { value: 'none', label: 'Без кнопки' },
  { value: 'hotel', label: 'Открыть отель' },
  { value: 'details', label: 'Подробнее' },
  { value: 'tours', label: 'Смотреть туры (по фильтру)' },
  { value: 'promotion', label: 'Открыть акцию' },
  { value: 'get_offer', label: 'Получить предложение' },
  { value: 'booking', label: 'Перейти к заявке / брони' },
  { value: 'contact_manager', label: 'Связаться с менеджером' },
  { value: 'destination', label: 'Смотреть направление' },
  { value: 'external_url', label: 'Внешняя ссылка (HTTPS)' },
];

export async function extractVideoPosterAndMeta(
  file: File
): Promise<{ posterBlob: Blob | null; width: number | null; height: number | null; duration: number | null }> {
  if (!file.type.startsWith('video/')) {
    return { posterBlob: null, width: null, height: null, duration: null };
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    return await new Promise((resolve) => {
      const video = document.createElement('video');
      video.preload = 'metadata';
      video.muted = true;
      video.playsInline = true;
      video.src = objectUrl;

      let settled = false;
      const done = (res: { posterBlob: Blob | null; width: number | null; height: number | null; duration: number | null }) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(res);
      };

      const timer = setTimeout(() => {
        done({ posterBlob: null, width: null, height: null, duration: null });
      }, 6000);

      video.onloadedmetadata = () => {
        const targetSeek = Number.isFinite(video.duration) && video.duration > 0.3 ? 0.2 : 0;
        try {
          video.currentTime = targetSeek;
        } catch {
          done({
            posterBlob: null,
            width: video.videoWidth || null,
            height: video.videoHeight || null,
            duration: Number.isFinite(video.duration) ? Math.round(video.duration * 10) / 10 : null,
          });
        }
      };

      video.onseeked = () => {
        try {
          const canvas = document.createElement('canvas');
          const w = video.videoWidth || 720;
          const h = video.videoHeight || 1280;
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(video, 0, 0, w, h);
            canvas.toBlob(
              (blob) => {
                done({
                  posterBlob: blob,
                  width: video.videoWidth || null,
                  height: video.videoHeight || null,
                  duration: Number.isFinite(video.duration) ? Math.round(video.duration * 10) / 10 : null,
                });
              },
              'image/jpeg',
              0.84
            );
            return;
          }
        } catch {
          // ignore canvas errors
        }
        done({
          posterBlob: null,
          width: video.videoWidth || null,
          height: video.videoHeight || null,
          duration: Number.isFinite(video.duration) ? Math.round(video.duration * 10) / 10 : null,
        });
      };

      video.onerror = () => {
        done({ posterBlob: null, width: null, height: null, duration: null });
      };
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function extractImageDimensions(
  file: File
): Promise<{ width: number | null; height: number | null }> {
  if (!file.type.startsWith('image/')) return { width: null, height: null };
  const objectUrl = URL.createObjectURL(file);
  try {
    return await new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve({ width: img.naturalWidth || null, height: img.naturalHeight || null });
      img.onerror = () => resolve({ width: null, height: null });
      img.src = objectUrl;
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function uploadStoryMediaFile(
  file: File,
  customPoster?: File | null
): Promise<{ url: string; poster_url: string | null; media: StoryMediaRecord }> {
  const fd = new FormData();
  fd.append('file', file);

  if (file.type.startsWith('video/')) {
    const meta = await extractVideoPosterAndMeta(file);
    if (customPoster) {
      fd.append('poster', customPoster);
    } else if (meta.posterBlob) {
      fd.append('poster', new File([meta.posterBlob], 'poster.jpg', { type: 'image/jpeg' }));
    }
    if (meta.width) fd.append('width', String(meta.width));
    if (meta.height) fd.append('height', String(meta.height));
    if (meta.duration) fd.append('duration_seconds', String(meta.duration));
  } else {
    const dims = await extractImageDimensions(file);
    if (dims.width) fd.append('width', String(dims.width));
    if (dims.height) fd.append('height', String(dims.height));
  }

  const res = await fetch('/api/admin/uploads/story', { method: 'POST', body: fd });
  const data = (await res.json()) as {
    url?: string;
    poster_url?: string | null;
    media?: StoryMediaRecord;
    error?: string;
  };
  if (!res.ok || !data.url || !data.media) {
    throw new Error(data.error || 'Не удалось загрузить медиафайл');
  }
  return { url: data.url, poster_url: data.poster_url ?? null, media: data.media };
}

export function formatBytesShort(bytes: number): string {
  if (!bytes || bytes <= 0) return 'Внешний URL';
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
}

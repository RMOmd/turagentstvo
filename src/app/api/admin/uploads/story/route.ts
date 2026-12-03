import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/admin/auth';
import {
  getStoriesModuleSettings,
  registerStoryMedia,
} from '@/lib/stories-v2-repo';
import {
  detectImageMagicBytes,
  detectStoryMediaMagicBytes,
  resolveUploadsDir,
} from '@/lib/uploads';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export async function POST(req: NextRequest) {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;

  const formData = await req.formData().catch(() => null);
  const file = formData?.get('file');
  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'Файл не передан (поле file)' }, { status: 400 });
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  const detected = detectStoryMediaMagicBytes(bytes);
  if (!detected) {
    return NextResponse.json(
      { error: 'Недопустимое содержимое файла: разрешены только JPG, PNG, WEBP, GIF или видео MP4 (H.264)' },
      { status: 400 }
    );
  }

  const settings = await getStoriesModuleSettings();
  const maxBytes =
    detected.mediaType === 'video' ? settings.max_video_mb * 1024 * 1024 : MAX_IMAGE_BYTES;

  if (file.size <= 0 || file.size > maxBytes) {
    return NextResponse.json(
      {
        error:
          detected.mediaType === 'video'
            ? `Размер MP4 видео должен быть до ${settings.max_video_mb} МБ`
            : 'Размер изображения должен быть до 5 МБ',
      },
      { status: 400 }
    );
  }

  const uploadDir = path.join(resolveUploadsDir(), 'stories');
  await fs.mkdir(uploadDir, { recursive: true });

  const fileName = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}${detected.ext}`;
  const fullPath = path.join(uploadDir, fileName);
  await fs.writeFile(fullPath, bytes);

  // Опциональный постер для видео (PNG/JPG/WEBP кадр, снятый на клиенте или загруженный вручную)
  let posterKey: string | null = null;
  let posterUrl: string | null = null;
  const posterFile = formData?.get('poster');
  if (posterFile instanceof File && posterFile.size > 0 && posterFile.size <= MAX_IMAGE_BYTES) {
    const posterBytes = Buffer.from(await posterFile.arrayBuffer());
    const detectedPoster = detectImageMagicBytes(posterBytes);
    if (detectedPoster) {
      const posterName = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}-poster${detectedPoster.ext}`;
      await fs.writeFile(path.join(uploadDir, posterName), posterBytes);
      posterKey = `stories/${posterName}`;
      posterUrl = `/uploads/stories/${posterName}`;
    }
  }

  const parseNum = (key: string): number | null => {
    const raw = formData?.get(key);
    if (typeof raw !== 'string' || !raw.trim()) return null;
    const n = Number(raw);
    return Number.isFinite(n) && n >= 0 ? n : null;
  };

  const altRu = typeof formData?.get('alt_ru') === 'string' ? String(formData.get('alt_ru')) : '';
  const altRo = typeof formData?.get('alt_ro') === 'string' ? String(formData.get('alt_ro')) : '';
  const altEn = typeof formData?.get('alt_en') === 'string' ? String(formData.get('alt_en')) : '';

  const media = await registerStoryMedia(
    {
      storage_key: `stories/${fileName}`,
      media_url: `/uploads/stories/${fileName}`,
      media_type: detected.mediaType,
      mime_type: detected.mime,
      file_size: bytes.length,
      width: parseNum('width'),
      height: parseNum('height'),
      duration_seconds: parseNum('duration_seconds'),
      poster_storage_key: posterKey,
      poster_url: posterUrl,
      alt_text: { ru: altRu, ro: altRo, en: altEn },
      focal_point_x: parseNum('focal_point_x') ?? 50,
      focal_point_y: parseNum('focal_point_y') ?? 50,
    },
    auth.admin.id
  );

  return NextResponse.json(
    { url: media.media_url, poster_url: media.poster_url, media },
    { status: 201, headers: { 'Cache-Control': 'no-store' } }
  );
}

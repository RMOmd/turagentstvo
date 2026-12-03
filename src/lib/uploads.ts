import path from 'node:path';

export interface DetectedImageType {
  ext: '.jpg' | '.png' | '.gif' | '.webp';
  mime: string;
}

export interface DetectedMediaType {
  ext: '.jpg' | '.png' | '.gif' | '.webp' | '.mp4';
  mime: string;
  mediaType: 'image' | 'video';
}

const MIME_BY_EXT: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.mp4': 'video/mp4',
};

export function resolveUploadsDir(): string {
  const configured = process.env.UPLOADS_DIR?.trim();
  if (configured) {
    return path.isAbsolute(configured) ? configured : path.resolve(/*turbopackIgnore: true*/ process.cwd(), configured);
  }
  return path.join(process.cwd(), 'data', 'uploads');
}

/**
 * Определяет формат изображения строго по магическим байтам содержимого файла,
 * игнорируя присланные клиентом Content-Type и расширение.
 */
export function detectImageMagicBytes(buf: Buffer): DetectedImageType | null {
  if (!buf || buf.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { ext: '.png', mime: 'image/png' };
  }

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: '.jpg', mime: 'image/jpeg' };
  }

  // GIF87a / GIF89a: 47 49 46 38 (37|39) 61
  if (
    buf[0] === 0x47 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x38 &&
    (buf[4] === 0x37 || buf[4] === 0x39) &&
    buf[5] === 0x61
  ) {
    return { ext: '.gif', mime: 'image/gif' };
  }

  // WEBP: RIFF....WEBP (52 49 46 46 ?? ?? ?? ?? 57 45 42 50)
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return { ext: '.webp', mime: 'image/webp' };
  }

  return null;
}

/**
 * Определяет MP4 (ISO BMFF) по боксу 'ftyp' в байтах 4..7.
 */
export function detectMp4MagicBytes(buf: Buffer): { ext: '.mp4'; mime: 'video/mp4' } | null {
  if (!buf || buf.length < 12) return null;
  // bytes 4..7 == 'ftyp' (0x66 0x74 0x79 0x70)
  if (buf[4] === 0x66 && buf[5] === 0x74 && buf[6] === 0x79 && buf[7] === 0x70) {
    return { ext: '.mp4', mime: 'video/mp4' };
  }
  return null;
}

export function detectStoryMediaMagicBytes(buf: Buffer): DetectedMediaType | null {
  const img = detectImageMagicBytes(buf);
  if (img) return { ...img, mediaType: 'image' };
  const vid = detectMp4MagicBytes(buf);
  if (vid) return { ...vid, mediaType: 'video' };
  return null;
}

/**
 * Безопасно разрешает путь к файлу внутри UPLOADS_DIR, пресекая path traversal и неразрешённые расширения.
 */
export function resolveSafeUploadFilePath(
  segments: string[]
): { filePath: string; contentType: string } | null {
  if (!Array.isArray(segments) || segments.length === 0) return null;

  for (const seg of segments) {
    if (!seg || seg === '.' || seg === '..' || seg.includes('\0') || seg.includes('/') || seg.includes('\\')) {
      return null;
    }
  }

  const root = path.resolve(/*turbopackIgnore: true*/ resolveUploadsDir());
  const candidate = path.resolve(/*turbopackIgnore: true*/ root, ...segments);
  const rootPrefix = root.endsWith(path.sep) ? root : `${root}${path.sep}`;
  if (!candidate.startsWith(rootPrefix)) {
    return null;
  }

  const ext = path.extname(candidate).toLowerCase();
  const contentType = MIME_BY_EXT[ext];
  if (!contentType) {
    return null;
  }

  return { filePath: candidate, contentType };
}

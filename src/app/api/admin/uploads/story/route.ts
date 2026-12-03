import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/admin/auth';
import { detectImageMagicBytes, resolveUploadsDir } from '@/lib/uploads';

const MAX_FILE_BYTES = 5 * 1024 * 1024;

export async function POST(req: NextRequest) {
  const auth = await requireAdminApi();
  if (auth.error) return auth.error;

  const formData = await req.formData().catch(() => null);
  const file = formData?.get('file');
  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'Файл не передан (поле file)' }, { status: 400 });
  }

  if (file.size <= 0 || file.size > MAX_FILE_BYTES) {
    return NextResponse.json(
      { error: 'Размер файла должен быть от 1 байта до 5 МБ' },
      { status: 400 }
    );
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  const detected = detectImageMagicBytes(bytes);
  if (!detected) {
    return NextResponse.json(
      { error: 'Недопустимое содержимое файла: разрешены только реальные JPG, PNG, WEBP или GIF' },
      { status: 400 }
    );
  }

  const uploadDir = path.join(resolveUploadsDir(), 'stories');
  await fs.mkdir(uploadDir, { recursive: true });

  const fileName = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}${detected.ext}`;
  const fullPath = path.join(uploadDir, fileName);
  await fs.writeFile(fullPath, bytes);

  return NextResponse.json(
    { url: `/uploads/stories/${fileName}` },
    { status: 201, headers: { 'Cache-Control': 'no-store' } }
  );
}

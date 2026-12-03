import fs from 'node:fs/promises';
import path from 'node:path';

const sourceRoot = path.join(process.cwd(), 'public', 'uploads');
const configured = (process.env.UPLOADS_DIR || '').trim();
const targetRoot = configured
  ? path.isAbsolute(configured)
    ? configured
    : path.resolve(process.cwd(), configured)
  : path.join(process.cwd(), 'data', 'uploads');

async function copyRecursive(srcDir, dstDir) {
  let copied = 0;
  let skipped = 0;

  let entries;
  try {
    entries = await fs.readdir(srcDir, { withFileTypes: true });
  } catch {
    return { copied, skipped };
  }

  await fs.mkdir(dstDir, { recursive: true });
  for (const entry of entries) {
    const srcPath = path.join(srcDir, entry.name);
    const dstPath = path.join(dstDir, entry.name);
    if (entry.isDirectory()) {
      const sub = await copyRecursive(srcPath, dstPath);
      copied += sub.copied;
      skipped += sub.skipped;
    } else if (entry.isFile()) {
      try {
        await fs.access(dstPath);
        skipped++;
      } catch {
        await fs.copyFile(srcPath, dstPath);
        copied++;
      }
    }
  }
  return { copied, skipped };
}

const result = await copyRecursive(sourceRoot, targetRoot);
console.log(
  JSON.stringify(
    {
      source: sourceRoot,
      target: targetRoot,
      copied: result.copied,
      skipped_existing: result.skipped,
      note: 'Исходные файлы в public/uploads оставлены; удалите вручную после проверки.',
    },
    null,
    2
  )
);

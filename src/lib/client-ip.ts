import type { NextRequest } from 'next/server';

/**
 * Возвращает IP клиента из заголовка x-real-ip только если TRUST_PROXY=1
 * (т.е. приложение стоит за доверенным обратным прокси вроде nginx, перезаписывающим заголовок).
 */
export function getClientIp(req: NextRequest | Request): string {
  if (process.env.TRUST_PROXY !== '1') {
    return 'untrusted';
  }
  return req.headers.get('x-real-ip')?.trim() || 'unknown';
}

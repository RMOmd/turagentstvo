export const GOOGLE_MAPS_HOSTS: ReadonlySet<string> = new Set([
  'www.google.com',
  'google.com',
  'maps.google.com',
  'maps.app.goo.gl',
  'www.google.md',
  'www.google.ro',
  'www.google.ru',
]);

export const TRIPADVISOR_HOSTS: ReadonlySet<string> = new Set([
  'www.tripadvisor.com',
  'tripadvisor.com',
  'www.tripadvisor.ru',
  'tripadvisor.ru',
  'www.tripadvisor.ro',
  'www.tripadvisor.co.uk',
  'www.tripadvisor.com.gr',
  'www.tripadvisor.com.tr',
  'www.tripadvisor.de',
  'www.tripadvisor.fr',
  'www.tripadvisor.es',
  'www.tripadvisor.it',
]);

/**
 * Проверяет, что строка является корректным HTTPS URL, ведущим строго на один из разрешённых доменов
 * (без userinfo, без редиректа на локальные/произвольные хосты).
 */
export function safeHttpsUrl(raw: string | null | undefined, allowedHosts: ReadonlySet<string>): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    if (!allowedHosts.has(parsed.hostname.toLowerCase())) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

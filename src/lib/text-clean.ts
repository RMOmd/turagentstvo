const ENTITY_MAP: Record<string, string> = {
  amp: '&',
  nbsp: ' ',
  quot: '"',
  apos: "'",
  lt: '<',
  gt: '>',
  ndash: '–',
  mdash: '—',
  laquo: '«',
  raquo: '»',
  hellip: '...',
};

/**
 * Декодирует все HTML-сущности и убирает остатки HTML-разметки из входящего текста.
 */
export function cleanText(input: string | null | undefined): string {
  if (!input) return '';
  let text = String(input).replace(/<[^>]+>/g, ' ');
  // Повторяем проход для двойного экранирования вроде &amp;quot;
  for (let pass = 0; pass < 2; pass++) {
    text = text
      .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
      .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
      .replace(/&([a-z]+);/gi, (full, name) => ENTITY_MAP[name.toLowerCase()] ?? full);
  }
  return text.replace(/\s+/g, ' ').trim();
}

interface ScrapflyResponse {
  result?: {
    status_code: number;
    content: string;
  };
  message?: string;
}

/**
 * Клиент для Scrapfly Scraping API с поддержкой ротации ключей при исчерпании лимита (402/429).
 * Читает SCRAPFLY_API_KEYS (через запятую) или SCRAPFLY_API_KEY из .env.local.
 */
export async function scrapflyFetchHtml(
  targetUrl: string,
  options: { renderJs?: boolean; asp?: boolean; country?: string } = {}
): Promise<string> {
  const keysRaw = process.env.SCRAPFLY_API_KEYS || process.env.SCRAPFLY_API_KEY || '';
  const keys = keysRaw
    .split(',')
    .map((k) => k.trim())
    .filter(Boolean);

  if (keys.length === 0) {
    throw new Error('SCRAPFLY_API_KEY / SCRAPFLY_API_KEYS is not configured');
  }

  let lastError = 'Unknown Scrapfly error';

  for (const apiKey of keys) {
    const endpoint = new URL('https://api.scrapfly.io/scrape');
    endpoint.searchParams.set('key', apiKey);
    endpoint.searchParams.set('url', targetUrl);
    endpoint.searchParams.set('asp', String(options.asp ?? true));
    endpoint.searchParams.set('render_js', String(options.renderJs ?? false));
    if (options.country) {
      endpoint.searchParams.set('country', options.country);
    }

    const res = await fetch(endpoint.toString(), {
      signal: AbortSignal.timeout(30_000),
    });

    const data = (await res.json()) as ScrapflyResponse;
    if (res.ok && data.result?.content) {
      return data.result.content;
    }

    lastError = `Scrapfly (${res.status}): ${data.message || 'Empty content'}`;
    // При исчерпании лимита (402 Payment Required / 429 Too Many Requests) пробуем следующий ключ
    if (res.status === 402 || res.status === 429) {
      continue;
    }
    throw new Error(lastError);
  }

  throw new Error(`All Scrapfly keys exhausted. Last error: ${lastError}`);
}

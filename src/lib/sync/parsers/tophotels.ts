import type { RawExternalReview } from '../connectors';
import { scrapflyFetchHtml } from '../scrapfly';

/**
 * HTTP-парсер живых отзывов с TopHotels (tophotels.ru/hotel/<id>/reviews/list).
 * При наличии SCRAPFLY_API_KEY / SCRAPFLY_API_KEYS автоматически идет через Scrapfly API.
 */
export async function fetchTopHotelsReviews(hotelExternalId: string): Promise<RawExternalReview[]> {
  const cleanId = hotelExternalId.trim().replace(/^tophotels_/, '');
  if (!cleanId) {
    throw new Error(`Invalid TopHotels ID: ${hotelExternalId}`);
  }

  const url = `https://tophotels.ru/hotel/${cleanId}/reviews/list`;
  let html = '';

  if (process.env.SCRAPFLY_API_KEY || process.env.SCRAPFLY_API_KEYS) {
    html = await scrapflyFetchHtml(url, { asp: true, renderJs: false, country: 'ru' });
  } else {
    const res = await fetch(url, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'ru-RU,ru;q=0.9',
      },
      signal: AbortSignal.timeout(12_000),
    });

    if (!res.ok) {
      throw new Error(`TopHotels HTTP ${res.status}`);
    }
    html = await res.text();
  }

  if (html.includes('captcha') || html.includes('Cloudflare')) {
    throw new Error('TopHotels anti-bot/CAPTCHA challenge encountered');
  }

  const reviews: RawExternalReview[] = [];
  const blocks = html.split('<section class="js-review hreview').slice(1);

  for (const rawBlock of blocks) {
    if (reviews.length >= 25) break;
    const endIdx = rawBlock.indexOf('</section>');
    const block = endIdx > 0 ? rawBlock.slice(0, endIdx) : rawBlock;

    const idMatch = block.match(/\/review\/(\d+)/);
    const rateMatch = block.match(/hreview__bb-rate[\s\S]*?<b[^>]*>([0-9.,]+)<\/b>/i);
    const foodMatch = block.match(/hreview__bb-food[\s\S]*?<b[^>]*>([0-9.,]+)<\/b>/i);
    const titleMatch = block.match(/bth__ttl-h1[^>]*>([\s\S]*?)<\/a>/i);
    const textMatch = block.match(/bth__txt[^>]*>([\s\S]*?)<\/a>/i);
    const dateMatch = block.match(/<span>(\d{2}\.\d{2}\.\d{4})<\/span>/);
    const authorMatch = block.match(/hreview__user-name[^>]*>([\s\S]*?)<\/div>/i);

    const bodyText = textMatch ? textMatch[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() : '';
    const titleText = titleMatch ? titleMatch[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() : '';
    const fullText = [titleText, bodyText].filter(Boolean).join('. ');
    if (!fullText) continue;

    let isoDate = new Date().toISOString().slice(0, 10);
    if (dateMatch) {
      const [dd, mm, yyyy] = dateMatch[1].split('.');
      isoDate = `${yyyy}-${mm}-${dd}`;
    }

    const rawRating = rateMatch ? parseFloat(rateMatch[1].replace(',', '.')) : 4.5;
    const score10 = rawRating <= 5 ? Math.round(rawRating * 2 * 10) / 10 : rawRating;

    const rawFood = foodMatch ? parseFloat(foodMatch[1].replace(',', '.')) : null;
    const food10 = rawFood !== null ? (rawFood <= 5 ? Math.round(rawFood * 2 * 10) / 10 : rawFood) : null;

    reviews.push({
      external_review_id: idMatch ? `th_${idMatch[1]}` : null,
      author: authorMatch ? authorMatch[1].trim() : 'Турист TopHotels',
      rating: score10,
      food_rating: food10,
      beach_rating: null,
      quiet_rating: null,
      kids_rating: null,
      review_date: isoDate,
      text: fullText,
    });
  }

  return reviews;
}

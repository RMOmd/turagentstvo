export interface SourceRatingInput {
  source: 'Google' | 'TripAdvisor' | 'TopHotels';
  score: number | null | undefined;
  reviewsCount: number | null | undefined;
}

export interface WeightedRatingOutput {
  final_score_10: number | null;
  total_reviews: number;
  sources: ('Google' | 'TripAdvisor' | 'TopHotels')[];
}

/**
 * Приводит оценку к 10-балльной шкале (5-балльные площадки умножаются на 2).
 */
export function normalizeScore10(score: number | null | undefined): number | null {
  if (score === null || score === undefined || !Number.isFinite(score) || score <= 0) {
    return null;
  }
  const normalized = score <= 5.0 ? score * 2 : score;
  return Math.min(10, Math.max(1, Math.round(normalized * 100) / 100));
}

/**
 * Единая формула взвешенного рейтинга из 3 источников:
 * final_score_10 = round(sum(score_10_i * ln(N_i + 1)) / sum(ln(N_i + 1)), 2)
 * Источники с score == null или reviewsCount <= 0 исключаются из расчёта.
 */
export function computeWeightedFinalScore(inputs: SourceRatingInput[]): WeightedRatingOutput {
  let weightedSum = 0;
  let weightTotal = 0;
  let totalReviews = 0;
  const sources: ('Google' | 'TripAdvisor' | 'TopHotels')[] = [];

  for (const item of inputs) {
    const score10 = normalizeScore10(item.score);
    const n = item.reviewsCount ?? 0;
    if (score10 === null || n <= 0) continue;

    const weight = Math.log(n + 1);
    if (weight <= 0) continue;

    weightedSum += score10 * weight;
    weightTotal += weight;
    totalReviews += n;
    sources.push(item.source);
  }

  if (weightTotal <= 0) {
    return { final_score_10: null, total_reviews: 0, sources: [] };
  }

  return {
    final_score_10: Math.round((weightedSum / weightTotal) * 100) / 100,
    total_reviews: totalReviews,
    sources,
  };
}

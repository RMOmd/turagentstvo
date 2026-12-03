import { Suspense } from 'react';
import { connection } from 'next/server';
import { getAllCountries, searchHotels } from '@/lib/hotels-repo';
import { searchCityEvents } from '@/lib/events-repo';
import { getPublicStories } from '@/lib/stories-repo';
import {
  getPublicStoriesOverview,
  getStoriesModuleSettings,
} from '@/lib/stories-v2-repo';
import { getFxRatesSnapshot } from '@/lib/fx';
import TravelWorkspace from '@/components/travel/TravelWorkspace';

async function LiveTravelWorkspace() {
  await connection();

  const now = new Date();
  const dateFrom = now.toISOString().slice(0, 10);
  const toDate = new Date(now);
  toDate.setDate(toDate.getDate() + 7);
  const dateTo = toDate.toISOString().slice(0, 10);

  const [countries, hotels, events, stories, storiesOverview, storySettings, fxRates] =
    await Promise.all([
      getAllCountries(),
      searchHotels({
        sort_by: 'overall_score',
        date_from: dateFrom,
        date_to: dateTo,
        limit: 5000,
      }),
      searchCityEvents({ date_from: dateFrom, date_to: dateTo, limit: 150 }),
      getPublicStories(),
      getPublicStoriesOverview(),
      getStoriesModuleSettings(),
      getFxRatesSnapshot(),
    ]);

  return (
    <TravelWorkspace
      initialCountries={countries}
      initialHotels={hotels}
      initialEvents={events}
      initialStories={stories}
      initialStoriesOverview={storiesOverview}
      initialStoryPlayerConfig={{
        default_photo_duration: storySettings.default_photo_duration,
        video_completion_threshold: storySettings.video_completion_threshold,
      }}
      initialFxRates={fxRates}
      initialDateFrom={dateFrom}
      initialDateTo={dateTo}
    />
  );
}

export default function HomePage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#0F1419]" />}>
      <LiveTravelWorkspace />
    </Suspense>
  );
}

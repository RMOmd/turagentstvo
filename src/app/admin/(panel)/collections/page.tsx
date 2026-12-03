import { Suspense } from 'react';
import { requireAdminPage } from '@/lib/admin/auth';
import { getAllCountries } from '@/lib/hotels-repo';
import {
  getStoriesAnalyticsReport,
  getStoriesModuleSettings,
  listCollectionsV2,
  listHighlightsV2,
  listStoriesV2,
  listStoryMedia,
} from '@/lib/stories-v2-repo';
import TravelStoriesAdmin from '@/components/admin/stories/TravelStoriesAdmin';

async function AdminCollectionsContent() {
  const admin = await requireAdminPage();
  const [stories, highlights, collections, media, analytics, settings, countries] = await Promise.all([
    listStoriesV2(),
    listHighlightsV2(),
    listCollectionsV2(),
    listStoryMedia(),
    getStoriesAnalyticsReport(30),
    getStoriesModuleSettings(),
    getAllCountries(),
  ]);

  return (
    <TravelStoriesAdmin
      initialTab="collections"
      initialStories={stories}
      initialHighlights={highlights}
      initialCollections={collections}
      initialMedia={media}
      initialAnalytics={analytics}
      initialSettings={settings}
      adminRole={admin.role}
      countries={countries}
    />
  );
}

export default function AdminCollectionsPage() {
  return (
    <Suspense fallback={<div className="py-10 text-center text-xs text-[#0F1419]/50">Загрузка коллекций...</div>}>
      <AdminCollectionsContent />
    </Suspense>
  );
}

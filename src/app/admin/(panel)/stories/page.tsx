import { Suspense } from 'react';
import { requireAdminPage } from '@/lib/admin/auth';
import { listAllStories } from '@/lib/stories-repo';
import { getAllCountries } from '@/lib/hotels-repo';
import StoriesManager from '@/components/admin/StoriesManager';

async function AdminStoriesContent() {
  await requireAdminPage();
  const stories = listAllStories();
  const countries = getAllCountries();
  return <StoriesManager initialStories={stories} countries={countries} />;
}

export default function AdminStoriesPage() {
  return (
    <Suspense fallback={<div className="py-10 text-center text-xs text-[#0F1419]/50">Загрузка Stories...</div>}>
      <AdminStoriesContent />
    </Suspense>
  );
}

import { Suspense } from 'react';
import { requireAdminPage } from '@/lib/admin/auth';
import RatingsManager from '@/components/RatingsManager';

async function AdminRatingsContent() {
  await requireAdminPage();
  return <RatingsManager embeddedInAdmin />;
}

export default function AdminRatingsPage() {
  return (
    <Suspense fallback={<div className="py-10 text-center text-xs text-[#0F1419]/50">Загрузка рейтингов...</div>}>
      <AdminRatingsContent />
    </Suspense>
  );
}

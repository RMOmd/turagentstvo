import { Suspense } from 'react';
import { requireAdminPage } from '@/lib/admin/auth';
import BookingsManager from '@/components/admin/BookingsManager';

async function AdminBookingsContent() {
  await requireAdminPage();
  return <BookingsManager />;
}

export default function AdminBookingsPage() {
  return (
    <Suspense fallback={<div className="py-10 text-center text-xs text-[#0F1419]/50">Загрузка заявок...</div>}>
      <AdminBookingsContent />
    </Suspense>
  );
}

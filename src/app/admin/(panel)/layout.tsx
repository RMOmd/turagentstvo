import { Suspense } from 'react';
import { requireAdminPage } from '@/lib/admin/auth';
import { getNewBookingsCount } from '@/lib/bookings';
import AdminShell from '@/components/admin/AdminShell';

async function ProtectedAdminLayout({ children }: { children: React.ReactNode }) {
  const admin = await requireAdminPage();
  const newBookingsCount = await getNewBookingsCount();
  return <AdminShell admin={admin} newBookingsCount={newBookingsCount}>{children}</AdminShell>;
}

export default function AdminPanelLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#0F1419]" />}>
      <ProtectedAdminLayout>{children}</ProtectedAdminLayout>
    </Suspense>
  );
}

import { Suspense } from 'react';
import { listAdminUsers, requireAdminPage } from '@/lib/admin/auth';
import AdminUsersManager from '@/components/admin/AdminUsersManager';

async function AdminUsersContent() {
  const currentAdmin = await requireAdminPage({ requireSuperadmin: true });
  const users = await listAdminUsers();
  return <AdminUsersManager initialUsers={users} currentAdminId={currentAdmin.id} />;
}

export default function AdminUsersPage() {
  return (
    <Suspense fallback={<div className="py-10 text-center text-xs text-[#0F1419]/50">Загрузка администраторов...</div>}>
      <AdminUsersContent />
    </Suspense>
  );
}

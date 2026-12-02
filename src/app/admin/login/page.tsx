import { Suspense } from 'react';
import { connection } from 'next/server';
import { redirect } from 'next/navigation';
import { getAdminFromCookies } from '@/lib/admin/auth';
import AdminLoginClient from '@/components/admin/AdminLoginClient';

async function LoginGate() {
  await connection();
  const existing = await getAdminFromCookies();
  if (existing) {
    redirect('/admin/stories');
  }
  return <AdminLoginClient />;
}

export default function AdminLoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#0F1419]" />}>
      <LoginGate />
    </Suspense>
  );
}

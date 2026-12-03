'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Compass,
  Sparkles,
  Layers,
  Users,
  Star,
  Inbox,
  RefreshCw,
  ExternalLink,
  LogOut,
  ShieldCheck,
} from 'lucide-react';
import type { AdminUser } from '@/types/admin';
import type { SyncRunReport } from '@/lib/sync/sync-service';

interface Props {
  admin: AdminUser;
  newBookingsCount?: number;
  children: React.ReactNode;
}

export default function AdminShell({ admin, newBookingsCount = 0, children }: Props) {
  const pathname = usePathname();
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncReport, setSyncReport] = useState<SyncRunReport | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  async function handleAdminSync() {
    setSyncing(true);
    setSyncError(null);
    try {
      const res = await fetch('/api/admin/sync', { method: 'POST' });
      const data = (await res.json()) as { report?: SyncRunReport; error?: string };
      if (!res.ok) {
        setSyncError(data.error || 'Ошибка синхронизации');
        return;
      }
      if (data.report) setSyncReport(data.report);
    } catch {
      setSyncError('Сетевая ошибка синхронизации');
    } finally {
      setSyncing(false);
    }
  }

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await fetch('/api/admin/auth/logout', { method: 'POST' });
      router.replace('/admin/login');
      router.refresh();
    } finally {
      setLoggingOut(false);
    }
  }

  const navItems = [
    { href: '/admin/bookings', label: 'Заявки', icon: Inbox, show: true, badge: newBookingsCount },
    { href: '/admin/stories', label: 'Stories', icon: Sparkles, show: true, badge: 0 },
    { href: '/admin/collections', label: 'Подборки', icon: Layers, show: true, badge: 0 },
    { href: '/admin/ratings', label: 'Рейтинги', icon: Star, show: true, badge: 0 },
    { href: '/admin/users', label: 'Администраторы', icon: Users, show: admin.role === 'superadmin', badge: 0 },
  ].filter((item) => item.show);

  return (
    <div className="min-h-screen bg-[#F4F6F9] text-[#0F1419] flex flex-col">
      <header className="sticky top-0 z-30 bg-[#0F1419] text-white border-b border-white/10">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-4">
            <Link href="/admin/stories" className="flex items-center gap-2">
              <Compass className="h-5 w-5 text-[#007A87]" />
              <span className="font-mono text-sm font-bold tracking-[0.18em]">AERO // ADMIN</span>
            </Link>

            <nav className="hidden md:flex items-center gap-1.5">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-[#007A87] text-white'
                        : 'text-white/70 hover:text-white hover:bg-[#161B22]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {item.label}
                    {item.badge > 0 && (
                      <span className="ml-0.5 rounded-full bg-[#D96B27] px-1.5 py-0.2 text-[10px] font-bold text-white">
                        {item.badge}
                      </span>
                    )}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="hidden sm:flex items-center gap-2 rounded-full bg-[#161B22] border border-white/10 px-3 py-1 text-xs">
              <ShieldCheck className="h-3.5 w-3.5 text-[#D96B27]" />
              <span className="font-semibold text-white">{admin.name}</span>
              <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] uppercase tracking-wider text-white/75">
                {admin.role}
              </span>
            </div>

            {admin.role === 'superadmin' && (
              <button
                onClick={handleAdminSync}
                disabled={syncing}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[#161B22] px-3 py-1.5 text-xs font-medium text-white/90 hover:border-[#007A87] transition-colors disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 text-[#007A87] ${syncing ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">{syncing ? 'Синхр...' : 'Синхронизация'}</span>
              </button>
            )}

            <a
              href="/"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[#161B22] px-3 py-1.5 text-xs font-medium text-white/90 hover:border-[#007A87] transition-colors"
            >
              <ExternalLink className="h-3.5 w-3.5 text-[#007A87]" />
              <span className="hidden sm:inline">Открыть сайт</span>
            </a>

            <button
              onClick={handleLogout}
              disabled={loggingOut}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#D96B27] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#c25b1d] disabled:opacity-50 transition-colors"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Выйти</span>
            </button>
          </div>
        </div>

        {/* Мобильная навигация */}
        <div className="flex md:hidden items-center gap-1.5 overflow-x-auto px-4 pb-2.5 no-scrollbar">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`shrink-0 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                  active ? 'bg-[#007A87] text-white' : 'bg-[#161B22] text-white/75 border border-white/10'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {item.label}
                {item.badge > 0 && (
                  <span className="ml-0.5 rounded-full bg-[#D96B27] px-1.5 py-0.2 text-[10px] font-bold text-white">
                    {item.badge}
                  </span>
                )}
              </Link>
            );
          })}
        </div>

        {(syncReport || syncError) && (
          <div className="bg-[#161B22] border-t border-white/10 px-4 py-2 text-xs text-white/85">
            <div className="mx-auto flex max-w-7xl items-center justify-between gap-2">
              {syncError ? (
                <span className="text-red-300">{syncError}</span>
              ) : (
                <span>
                  Источников: <b>{syncReport!.checked_sources}</b> · Новых отзывов: <b>{syncReport!.inserted_reviews}</b> ·
                  Дублей пропущено: <b>{syncReport!.skipped_duplicates}</b> · Пересчитано: <b>{syncReport!.rescored_hotels}</b>
                </span>
              )}
              <button
                onClick={() => {
                  setSyncReport(null);
                  setSyncError(null);
                }}
                className="text-[#D96B27] font-medium"
              >
                Закрыть
              </button>
            </div>
          </div>
        )}
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
        {children}
      </main>
    </div>
  );
}

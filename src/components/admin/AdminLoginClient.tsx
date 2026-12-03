'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Compass, Lock, Mail, ArrowRight } from 'lucide-react';

export default function AdminLoginClient() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/admin/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error || 'Ошибка входа');
        return;
      }
      router.replace('/admin/stories');
      router.refresh();
    } catch {
      setError('Сетевая ошибка при входе');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#0F1419] text-white flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-md rounded-3xl bg-[#161B22] border border-white/10 p-6 sm:p-8 shadow-2xl space-y-6">
        <div className="space-y-2 text-center">
          <div className="inline-flex items-center gap-2 rounded-full bg-[#0F1419] border border-white/10 px-3.5 py-1.5">
            <Compass className="h-4 w-4 text-[#007A87]" />
            <span className="font-mono text-xs font-bold tracking-[0.2em]">AERO // ROUTE</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight pt-1">Вход в админ-панель</h1>
          <p className="text-xs text-white/60">
            Управление Stories, акциями из Кишинёва (RMO) и редакторами
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-[11px] uppercase tracking-wider text-white/60">
              Email администратора
            </label>
            <div className="relative">
              <Mail className="h-4 w-4 text-white/40" style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)' }} />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@aeroroute.md"
                style={{ paddingLeft: 38 }}
                className="w-full rounded-xl bg-[#0F1419] border border-white/15 pr-3.5 py-2.5 text-sm text-white placeholder:text-white/35 outline-none focus:border-[#007A87]"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-[11px] uppercase tracking-wider text-white/60">
              Пароль
            </label>
            <div className="relative">
              <Lock className="h-4 w-4 text-white/40" style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)' }} />
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                style={{ paddingLeft: 38 }}
                className="w-full rounded-xl bg-[#0F1419] border border-white/15 pr-3.5 py-2.5 text-sm text-white placeholder:text-white/35 outline-none focus:border-[#007A87]"
              />
            </div>
          </div>

          {error && (
            <div className="rounded-xl bg-[#D96B27]/15 border border-[#D96B27]/40 px-3.5 py-2.5 text-xs text-[#ffb084]">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#007A87] py-3 text-sm font-semibold text-white hover:bg-[#006470] disabled:opacity-50 transition-colors shadow-lg"
          >
            {loading ? 'Проверяем доступ...' : 'Войти в панель'}
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>

        <div className="pt-2 border-t border-white/10 flex items-center justify-between text-[11px] text-white/50">
          <Link href="/" className="hover:text-white transition-colors">
            ← На витрину сайта
          </Link>
          <span>scrypt · HttpOnly Session</span>
        </div>
      </div>
    </div>
  );
}

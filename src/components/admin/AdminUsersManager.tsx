'use client';

import React, { useState } from 'react';
import { UserPlus, Shield, Check, X, KeyRound } from 'lucide-react';
import type { AdminRole, AdminUser } from '@/types/admin';

interface Props {
  initialUsers: AdminUser[];
  currentAdminId: number;
}

export default function AdminUsersManager({ initialUsers, currentAdminId }: Props) {
  const [users, setUsers] = useState<AdminUser[]>(initialUsers);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<AdminRole>('editor');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [resetTargetId, setResetTargetId] = useState<number | null>(null);
  const [newPass, setNewPass] = useState('');

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setStatusMsg('');
    setSaving(true);
    try {
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, name, password, role }),
      });
      const data = (await res.json()) as { user?: AdminUser; error?: string };
      if (!res.ok || !data.user) {
        setError(data.error || 'Не удалось создать администратора');
        return;
      }
      setUsers((prev) => [...prev, data.user!]);
      setEmail('');
      setName('');
      setPassword('');
      setRole('editor');
      setStatusMsg(`Создан аккаунт: ${data.user.email}`);
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(u: AdminUser) {
    setError('');
    const res = await fetch(`/api/admin/users/${u.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ is_active: u.is_active === 1 ? 0 : 1 }),
    });
    const data = (await res.json()) as { user?: AdminUser; error?: string };
    if (!res.ok || !data.user) {
      setError(data.error || 'Ошибка обновления');
      return;
    }
    setUsers((prev) => prev.map((x) => (x.id === u.id ? data.user! : x)));
  }

  async function handleResetPassword(id: number) {
    if (newPass.trim().length < 12) {
      setError('Новый пароль должен быть не короче 12 символов');
      return;
    }
    setError('');
    const res = await fetch(`/api/admin/users/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: newPass.trim() }),
    });
    const data = (await res.json()) as { user?: AdminUser; error?: string };
    if (!res.ok || !data.user) {
      setError(data.error || 'Ошибка смены пароля');
      return;
    }
    setResetTargetId(null);
    setNewPass('');
    setStatusMsg(`Пароль обновлён для ${data.user.email}`);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#0F1419]">Администраторы и редакторы</h1>
          <p className="text-xs text-[#0F1419]/60">
            Управление учётными записями менеджеров (доступно только superadmin).
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-[#D96B27]/15 border border-[#D96B27]/40 px-4 py-2.5 text-xs font-medium text-[#9f3f06]">
          {error}
        </div>
      )}
      {statusMsg && (
        <div className="rounded-xl bg-[#007A87]/10 border border-[#007A87]/30 px-4 py-2.5 text-xs font-medium text-[#007A87]">
          {statusMsg}
        </div>
      )}

      <form onSubmit={handleCreate} className="rounded-2xl bg-white border border-[#0F1419]/10 p-4 sm:p-5 shadow-sm space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-[#0F1419]">
          <UserPlus className="h-4 w-4 text-[#007A87]" />
          Добавить менеджера
        </div>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email (manager@aeroroute.md)"
            className="rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs outline-none focus:border-[#007A87]"
          />
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Имя менеджера"
            className="rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs outline-none focus:border-[#007A87]"
          />
          <input
            type="password"
            required
            minLength={12}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Пароль (от 12 символов)"
            className="rounded-xl border border-[#0F1419]/15 px-3 py-2 text-xs outline-none focus:border-[#007A87]"
          />
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as AdminRole)}
            className="rounded-xl border border-[#0F1419]/15 bg-white px-3 py-2 text-xs outline-none focus:border-[#007A87]"
          >
            <option value="editor">editor (Контент Stories)</option>
            <option value="superadmin">superadmin (Полный доступ)</option>
          </select>
          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-[#007A87] px-4 py-2 text-xs font-semibold text-white hover:bg-[#006470] disabled:opacity-50 transition-colors"
          >
            {saving ? 'Создание...' : '+ Добавить'}
          </button>
        </div>
      </form>

      <div className="rounded-2xl bg-white border border-[#0F1419]/10 shadow-sm overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[#0F1419]/10 text-[#0F1419]/55 uppercase tracking-wider text-[10px]">
              <th className="py-3 px-4">Администратор</th>
              <th className="py-3 px-4">Роль</th>
              <th className="py-3 px-4">Статус</th>
              <th className="py-3 px-4">Последний вход</th>
              <th className="py-3 px-4 text-right">Действия</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className="border-b border-[#0F1419]/5 last:border-0">
                <td className="py-3 px-4">
                  <div className="font-semibold text-[#0F1419]">{u.name}</div>
                  <div className="text-[11px] text-[#0F1419]/55">{u.email}</div>
                </td>
                <td className="py-3 px-4">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                      u.role === 'superadmin'
                        ? 'bg-[#D96B27]/15 text-[#D96B27]'
                        : 'bg-[#007A87]/10 text-[#007A87]'
                    }`}
                  >
                    <Shield className="h-3 w-3" />
                    {u.role}
                  </span>
                </td>
                <td className="py-3 px-4">
                  {u.is_active === 1 ? (
                    <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                      <Check className="h-3.5 w-3.5" /> Активен
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-rose-600 font-semibold">
                      <X className="h-3.5 w-3.5" /> Отключён
                    </span>
                  )}
                </td>
                <td className="py-3 px-4 text-[#0F1419]/60">
                  {u.last_login_at ? u.last_login_at.slice(0, 16).replace('T', ' ') : '—'}
                </td>
                <td className="py-3 px-4 text-right space-x-2">
                  {resetTargetId === u.id ? (
                    <span className="inline-flex items-center gap-1.5">
                      <input
                        type="password"
                        value={newPass}
                        onChange={(e) => setNewPass(e.target.value)}
                        placeholder="Новый пароль..."
                        className="w-32 rounded-lg border border-[#0F1419]/20 px-2 py-1 text-xs outline-none"
                      />
                      <button
                        onClick={() => handleResetPassword(u.id)}
                        className="rounded-lg bg-[#007A87] px-2.5 py-1 text-[11px] font-semibold text-white"
                      >
                        Ок
                      </button>
                      <button
                        onClick={() => { setResetTargetId(null); setNewPass(''); }}
                        className="text-[11px] text-[#0F1419]/60"
                      >
                        Отмена
                      </button>
                    </span>
                  ) : (
                    <>
                      <button
                        onClick={() => { setResetTargetId(u.id); setNewPass(''); }}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#0F1419]/15 px-2.5 py-1 text-[11px] font-medium hover:border-[#007A87]"
                      >
                        <KeyRound className="h-3 w-3" /> Пароль
                      </button>
                      {u.id !== currentAdminId && (
                        <button
                          onClick={() => toggleActive(u)}
                          className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                            u.is_active === 1
                              ? 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                              : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                          }`}
                        >
                          {u.is_active === 1 ? 'Отключить' : 'Включить'}
                        </button>
                      )}
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Check, Inbox, Loader2 } from 'lucide-react';

interface AdminBookingRow {
  id: number;
  hotel_id: number;
  hotel_name: string;
  departure_city: string;
  date_from: string;
  date_to: string;
  guests: number;
  children: number;
  nights: number;
  total_display: string;
  client_name: string;
  client_contact: string;
  status: 'new' | 'in_progress' | 'done' | 'cancelled';
  manager_note: string | null;
  consent_at: string | null;
  created_at: string;
}

const STATUS_LABELS: Record<AdminBookingRow['status'], { label: string; badgeClass: string }> = {
  new: { label: 'Новая', badgeClass: 'bg-amber-100 text-amber-900 border-amber-300' },
  in_progress: { label: 'В работе', badgeClass: 'bg-sky-100 text-sky-900 border-sky-300' },
  done: { label: 'Подтверждена', badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-300' },
  cancelled: { label: 'Отменена', badgeClass: 'bg-slate-100 text-slate-700 border-slate-300' },
};

const PAGE_SIZE = 25;

export default function BookingsManager() {
  const [bookings, setBookings] = useState<AdminBookingRow[]>([]);
  const [counts, setCounts] = useState({ all: 0, new: 0, in_progress: 0, done: 0, cancelled: 0 });
  const [statusFilter, setStatusFilter] = useState<'all' | AdminBookingRow['status']>('all');
  const [page, setPage] = useState(0);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [notesDraft, setNotesDraft] = useState<Record<number, string>>({});
  const [savingId, setSavingId] = useState<number | null>(null);
  const [savedId, setSavedId] = useState<number | null>(null);
  const [error, setError] = useState('');

  const loadBookings = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const sp = new URLSearchParams({
        status: statusFilter,
        limit: String(PAGE_SIZE),
        offset: String(page * PAGE_SIZE),
      });
      const res = await fetch(`/api/admin/bookings?${sp.toString()}`);
      const data = (await res.json()) as {
        bookings?: AdminBookingRow[];
        total?: number;
        counts?: typeof counts;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || 'Не удалось загрузить заявки');
        return;
      }
      setBookings(data.bookings || []);
      setTotal(data.total || 0);
      if (data.counts) setCounts(data.counts);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, page]);

  useEffect(() => {
    let cancelled = false;
    const sp = new URLSearchParams({
      status: statusFilter,
      limit: String(PAGE_SIZE),
      offset: String(page * PAGE_SIZE),
    });
    fetch(`/api/admin/bookings?${sp.toString()}`)
      .then((res) => res.json().then((data) => ({ ok: res.ok, data })))
      .then(({ ok, data }) => {
        if (cancelled) return;
        const payload = data as {
          bookings?: AdminBookingRow[];
          total?: number;
          counts?: typeof counts;
          error?: string;
        };
        if (!ok) {
          setError(payload.error || 'Не удалось загрузить заявки');
          return;
        }
        setBookings(payload.bookings || []);
        setTotal(payload.total || 0);
        if (payload.counts) setCounts(payload.counts);
      })
      .catch(() => {
        if (!cancelled) setError('Не удалось загрузить заявки');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [statusFilter, page]);

  async function updateBooking(
    id: number,
    patch: { status?: AdminBookingRow['status']; manager_note?: string }
  ) {
    setSavingId(id);
    setError('');
    try {
      const res = await fetch(`/api/admin/bookings/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const data = (await res.json()) as { booking?: AdminBookingRow; error?: string };
      if (!res.ok || !data.booking) {
        setError(data.error || 'Ошибка обновления заявки');
        return;
      }
      setBookings((prev) => prev.map((b) => (b.id === id ? data.booking! : b)));
      setSavedId(id);
      setTimeout(() => setSavedId((cur) => (cur === id ? null : cur)), 2000);
      loadBookings();
    } finally {
      setSavingId(null);
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#0F1419] flex items-center gap-2">
            <Inbox className="h-5 w-5 text-[#D96B27]" />
            Заявки на бронирование
          </h1>
          <p className="text-xs text-[#0F1419]/60">
            Просмотр клиентских заявок, смена статуса и заметки менеджера.
          </p>
        </div>
        <div className="text-xs font-semibold text-[#0F1419]/70 bg-white border border-[#0F1419]/10 rounded-xl px-3 py-1.5">
          Новых заявок: <span className="text-[#D96B27] font-bold">{counts.new}</span> · Всего: {counts.all}
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-[#D96B27]/15 border border-[#D96B27]/40 px-4 py-2.5 text-xs font-medium text-[#9f3f06]">
          {error}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {(
          [
            ['all', `Все (${counts.all})`],
            ['new', `Новые (${counts.new})`],
            ['in_progress', `В работе (${counts.in_progress})`],
            ['done', `Подтверждено (${counts.done})`],
            ['cancelled', `Отменено (${counts.cancelled})`],
          ] as Array<[typeof statusFilter, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => {
              setStatusFilter(key);
              setPage(0);
            }}
            className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
              statusFilter === key
                ? 'bg-[#007A87] text-white shadow-xs'
                : 'bg-white border border-[#0F1419]/10 text-[#0F1419]/75 hover:border-[#007A87]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading && bookings.length === 0 ? (
        <div className="flex items-center justify-center py-12 text-xs text-[#0F1419]/50 gap-2">
          <Loader2 className="h-4 w-4 animate-spin" />
          Загрузка заявок...
        </div>
      ) : bookings.length === 0 ? (
        <div className="rounded-2xl bg-white border border-[#0F1419]/10 p-8 text-center text-xs text-[#0F1419]/60">
          Заявок в выбранной категории пока нет.
        </div>
      ) : (
        <div className="space-y-3">
          {bookings.map((b) => {
            const meta = STATUS_LABELS[b.status] || STATUS_LABELS.new;
            const noteVal = notesDraft[b.id] ?? b.manager_note ?? '';
            return (
              <div
                key={b.id}
                className={`rounded-2xl border bg-white p-4 shadow-sm space-y-3 ${
                  b.status === 'new' ? 'border-amber-300 bg-amber-50/20' : 'border-[#0F1419]/10'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#0F1419]/10 pb-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-[#0F1419]/60">#{b.id}</span>
                    <span className="font-bold text-sm text-[#0F1419]">{b.hotel_name}</span>
                    <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${meta.badgeClass}`}>
                      {meta.label}
                    </span>
                    <span className="rounded-lg bg-[#D96B27]/10 px-2.5 py-0.5 text-xs font-bold text-[#D96B27]">
                      {b.total_display}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#0F1419]/55">
                    Создана: {b.created_at.slice(0, 16).replace('T', ' ')}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
                  <div>
                    <div className="text-[#0F1419]/50">Клиент</div>
                    <div className="font-semibold text-[#0F1419]">{b.client_name}</div>
                  </div>
                  <div>
                    <div className="text-[#0F1419]/50">Контакт</div>
                    <div className="font-semibold text-[#007A87] break-all">{b.client_contact}</div>
                  </div>
                  <div>
                    <div className="text-[#0F1419]/50">Поездка</div>
                    <div className="font-medium">
                      {b.departure_city} · {b.date_from} — {b.date_to} ({b.nights} ноч.)
                    </div>
                  </div>
                  <div>
                    <div className="text-[#0F1419]/50">Гости / Согласие</div>
                    <div className="font-medium">
                      {b.guests} взр.{b.children > 0 ? ` + ${b.children} дет.` : ''} ·{' '}
                      {b.consent_at ? `ПДн ок (${b.consent_at.slice(0, 10)})` : 'Без отметки ПДн'}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <select
                    value={b.status}
                    disabled={savingId === b.id}
                    onChange={(e) =>
                      updateBooking(b.id, { status: e.target.value as AdminBookingRow['status'] })
                    }
                    className="rounded-xl border border-[#0F1419]/15 bg-white px-3 py-1.5 text-xs font-semibold outline-none focus:border-[#007A87]"
                  >
                    <option value="new">Новая</option>
                    <option value="in_progress">В работе</option>
                    <option value="done">Подтверждена</option>
                    <option value="cancelled">Отменена</option>
                  </select>

                  <input
                    value={noteVal}
                    onChange={(e) => setNotesDraft((prev) => ({ ...prev, [b.id]: e.target.value }))}
                    placeholder="Заметка менеджера..."
                    className="flex-1 min-w-[200px] rounded-xl border border-[#0F1419]/15 px-3 py-1.5 text-xs outline-none focus:border-[#007A87]"
                  />

                  <button
                    type="button"
                    disabled={savingId === b.id}
                    onClick={() => updateBooking(b.id, { manager_note: noteVal })}
                    className="inline-flex items-center gap-1 rounded-xl bg-[#0F1419] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#007A87] disabled:opacity-50"
                  >
                    {savedId === b.id ? <Check className="h-3.5 w-3.5" /> : null}
                    {savedId === b.id ? 'Сохранено' : 'Сохранить'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-3 pt-2">
          <button
            type="button"
            disabled={page === 0}
            onClick={() => setPage((p) => Math.max(0, p - 1))}
            className="rounded-xl border border-[#0F1419]/15 bg-white px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
          >
            Назад
          </button>
          <span className="text-xs text-[#0F1419]/65">
            {page + 1} / {totalPages}
          </span>
          <button
            type="button"
            disabled={page + 1 >= totalPages}
            onClick={() => setPage((p) => p + 1)}
            className="rounded-xl border border-[#0F1419]/15 bg-white px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
          >
            Вперёд
          </button>
        </div>
      )}
    </div>
  );
}

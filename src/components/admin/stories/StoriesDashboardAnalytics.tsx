'use client';

import React from 'react';
import {
  Activity,
  BarChart3,
  Eye,
  Film,
  FolderOpen,
  Layers,
  MousePointerClick,
  Plus,
  Sparkles,
  TrendingUp,
  Upload,
} from 'lucide-react';
import type { StoriesAnalyticsReport } from '@/lib/stories-v2-repo';

interface Props {
  analytics: StoriesAnalyticsReport;
  mode: 'dashboard' | 'analytics';
  days: number;
  onChangeDays: (days: number) => void;
  onQuickCreateStory: () => void;
  onQuickCreateHighlight: () => void;
  onQuickCreateCollection: () => void;
  onOpenMedia: () => void;
}

export default function StoriesDashboardAnalytics({
  analytics,
  mode,
  days,
  onChangeDays,
  onQuickCreateStory,
  onQuickCreateHighlight,
  onQuickCreateCollection,
  onOpenMedia,
}: Props) {
  const { summary, totals, top_stories, top_highlights, daily_series } = analytics;

  const kpis = [
    { label: 'Активная лента', value: summary.active_feed_stories, sub: `из ${summary.total_stories} Stories`, icon: Sparkles, color: 'text-[#D96B27] bg-[#D96B27]/10' },
    { label: 'Highlights', value: summary.published_highlights, sub: `всего папок: ${summary.total_highlights}`, icon: FolderOpen, color: 'text-[#007A87] bg-[#007A87]/10' },
    { label: 'Collections', value: summary.published_collections, sub: `всего серий: ${summary.total_collections}`, icon: Layers, color: 'text-indigo-700 bg-indigo-50' },
    { label: 'Просмотры', value: totals.opens, sub: `уникальных: ${totals.unique_viewers}`, icon: Eye, color: 'text-emerald-700 bg-emerald-50' },
    { label: 'Досмотры', value: `${totals.completion_rate}%`, sub: `${totals.completions} полных`, icon: TrendingUp, color: 'text-sky-700 bg-sky-50' },
    { label: 'Клики CTA / CTR', value: totals.cta_clicks, sub: `CTR ${totals.ctr_percent}% · отелей: ${totals.hotel_opens}`, icon: MousePointerClick, color: 'text-amber-700 bg-amber-50' },
  ];

  const maxDailyViews = Math.max(1, ...daily_series.map((d) => d.views));

  return (
    <div className="space-y-6">
      {mode === 'dashboard' && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-white border border-[#0F1419]/10 p-4 shadow-sm">
          <div>
            <h2 className="text-sm font-bold text-[#0F1419]">Быстрые действия</h2>
            <p className="text-xs text-[#0F1419]/55">
              Медиабиблиотека: {summary.total_media} файлов ({summary.image_media} фото, {summary.video_media} видео)
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onQuickCreateStory}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#0F1419] px-4 py-2 text-xs font-semibold text-white hover:bg-[#007A87] transition-colors"
            >
              <Plus className="h-3.5 w-3.5" />
              Создать Story
            </button>
            <button
              type="button"
              onClick={onQuickCreateHighlight}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#0F1419]/15 bg-white px-4 py-2 text-xs font-semibold text-[#0F1419] hover:border-[#007A87] transition-colors"
            >
              <FolderOpen className="h-3.5 w-3.5 text-[#007A87]" />
              Создать Highlight
            </button>
            <button
              type="button"
              onClick={onQuickCreateCollection}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#0F1419]/15 bg-white px-4 py-2 text-xs font-semibold text-[#0F1419] hover:border-[#007A87] transition-colors"
            >
              <Layers className="h-3.5 w-3.5 text-indigo-600" />
              Создать Collection
            </button>
            <button
              type="button"
              onClick={onOpenMedia}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#0F1419]/15 bg-white px-4 py-2 text-xs font-semibold text-[#0F1419] hover:border-[#007A87] transition-colors"
            >
              <Upload className="h-3.5 w-3.5 text-[#D96B27]" />
              Загрузить медиа
            </button>
          </div>
        </div>
      )}

      {mode === 'analytics' && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-white border border-[#0F1419]/10 p-4 shadow-sm">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-[#007A87]" />
            <span className="text-sm font-bold text-[#0F1419]">Аналитика вовлечённости и конверсии</span>
          </div>
          <div className="flex items-center gap-1.5">
            {[7, 30, 90].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => onChangeDays(d)}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                  days === d ? 'bg-[#0F1419] text-white' : 'bg-[#0F1419]/5 text-[#0F1419]/70 hover:bg-[#0F1419]/10'
                }`}
              >
                {d} дней
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {kpis.map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.label} className="rounded-3xl bg-white border border-[#0F1419]/10 p-4 shadow-sm flex items-center gap-3.5">
              <div className={`h-11 w-11 rounded-2xl flex items-center justify-center shrink-0 ${item.color}`}>
                <Icon className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#0F1419]/50">{item.label}</p>
                <p className="text-2xl font-bold text-[#0F1419] leading-tight">{item.value}</p>
                <p className="text-xs text-[#0F1419]/60 truncate">{item.sub}</p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Воронка и статусы */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-3xl bg-white border border-[#0F1419]/10 p-5 shadow-sm space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#0F1419]/60">
            <Activity className="h-4 w-4 text-[#007A87]" />
            Воронка за {days} дн.
          </div>
          <div className="space-y-2.5 text-xs">
            {[
              { name: 'Показы блока (Impressions)', count: totals.impressions, pct: 100 },
              { name: 'Открытия Stories', count: totals.opens, pct: totals.impressions > 0 ? Math.min(100, Math.round((totals.opens / totals.impressions) * 100)) : totals.opens > 0 ? 100 : 0 },
              { name: 'Полные досмотры', count: totals.completions, pct: totals.completion_rate },
              { name: 'Клики по CTA', count: totals.cta_clicks, pct: totals.ctr_percent },
              { name: 'Открытия отелей / акций', count: totals.hotel_opens, pct: totals.opens > 0 ? Math.round((totals.hotel_opens / totals.opens) * 100) : 0 },
            ].map((step) => (
              <div key={step.name} className="space-y-1">
                <div className="flex items-center justify-between font-medium">
                  <span className="text-[#0F1419]">{step.name}</span>
                  <span className="font-mono text-[#0F1419]/75">{step.count}</span>
                </div>
                <div className="h-2 rounded-full bg-[#0F1419]/5 overflow-hidden">
                  <div className="h-full rounded-full bg-[#007A87]" style={{ width: `${Math.max(step.count > 0 ? 4 : 0, Math.min(100, step.pct))}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-3xl bg-white border border-[#0F1419]/10 p-5 shadow-sm space-y-3">
          <p className="text-xs font-bold uppercase tracking-wider text-[#0F1419]/60">
            Динамика просмотров по дням
          </p>
          {daily_series.length === 0 ? (
            <p className="text-xs text-[#0F1419]/50 py-8 text-center">
              Пока нет зафиксированных просмотров за выбранный период.
            </p>
          ) : (
            <div className="flex items-end gap-1.5 h-36 pt-2">
              {daily_series.slice(-14).map((d) => (
                <div key={d.date} className="flex-1 flex flex-col items-center gap-1 min-w-0" title={`${d.date}: просмотров ${d.views}, досмотров ${d.completions}, CTA ${d.cta_clicks}`}>
                  <div className="w-full flex-1 flex items-end justify-center">
                    <div
                      className="w-full max-w-[20px] rounded-t-md bg-[#007A87]/80 hover:bg-[#D96B27] transition-colors"
                      style={{ height: `${Math.max(8, Math.round((d.views / maxDailyViews) * 100))}%` }}
                    />
                  </div>
                  <span className="text-[9px] font-mono text-[#0F1419]/50 truncate w-full text-center">
                    {d.date.slice(5)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Таблица Top Stories & Top Highlights */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-3xl bg-white border border-[#0F1419]/10 p-5 shadow-sm space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#0F1419]/60">Топ Stories по просмотрам</h3>
          <div className="divide-y divide-[#0F1419]/10">
            {top_stories.slice(0, 6).map((st) => (
              <div key={st.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0 flex items-center gap-2">
                  {st.media_type === 'video' ? (
                    <Film className="h-3.5 w-3.5 shrink-0 text-[#D96B27]" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#007A87]" />
                  )}
                  <span className="font-semibold text-[#0F1419] truncate">{st.title.ru || st.slug}</span>
                </div>
                <div className="flex items-center gap-3 shrink-0 font-mono text-[11px] text-[#0F1419]/70">
                  <span title="Просмотры">👁 {st.views}</span>
                  <span title="Досмотры">✓ {st.completion_rate}%</span>
                  <span title="CTR">↗ {st.cta_clicks} ({st.ctr_percent}%)</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-3xl bg-white border border-[#0F1419]/10 p-5 shadow-sm space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#0F1419]/60">Популярные Highlights</h3>
          <div className="divide-y divide-[#0F1419]/10">
            {top_highlights.slice(0, 6).map((hl) => (
              <div key={hl.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                <span className="font-semibold text-[#0F1419] truncate">{hl.title.ru || hl.slug}</span>
                <div className="flex items-center gap-3 shrink-0 font-mono text-[11px] text-[#0F1419]/70">
                  <span>Открытий: {hl.opens}</span>
                  <span>Уник: {hl.unique_viewers}</span>
                  <span>Финиш: {hl.completions}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

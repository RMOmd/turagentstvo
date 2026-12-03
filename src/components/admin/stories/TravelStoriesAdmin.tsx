'use client';

import React, { useState } from 'react';
import {
  BarChart3,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  LayoutDashboard,
  Settings,
  Sparkles,
} from 'lucide-react';
import type { StoriesAnalyticsReport } from '@/lib/stories-v2-repo';
import type { AdminRole } from '@/types/admin';
import type {
  CollectionRecord,
  HighlightRecord,
  StoriesModuleSettings,
  StoryItemRecord,
  StoryMediaRecord,
} from '@/types/stories';
import type { CountryInfo } from '@/types/travel';
import StoriesDashboardAnalytics from './StoriesDashboardAnalytics';
import StoriesListTab from './StoriesListTab';
import HighlightsTab from './HighlightsTab';
import CollectionsTab from './CollectionsTab';
import MediaLibraryTab from './MediaLibraryTab';
import SettingsTab from './SettingsTab';
import StoryEditorModal from './StoryEditorModal';

export type AdminStoriesTabId =
  | 'dashboard'
  | 'stories'
  | 'highlights'
  | 'collections'
  | 'media'
  | 'analytics'
  | 'settings';

interface Props {
  initialTab?: AdminStoriesTabId;
  initialStories: StoryItemRecord[];
  initialHighlights: HighlightRecord[];
  initialCollections: CollectionRecord[];
  initialMedia: StoryMediaRecord[];
  initialAnalytics: StoriesAnalyticsReport;
  initialSettings: StoriesModuleSettings;
  adminRole: AdminRole;
  countries: CountryInfo[];
}

export default function TravelStoriesAdmin({
  initialTab = 'dashboard',
  initialStories,
  initialHighlights,
  initialCollections,
  initialMedia,
  initialAnalytics,
  initialSettings,
  adminRole,
  countries,
}: Props) {
  const [tab, setTab] = useState<AdminStoriesTabId>(initialTab);
  const [stories, setStories] = useState<StoryItemRecord[]>(initialStories);
  const [highlights, setHighlights] = useState<HighlightRecord[]>(initialHighlights);
  const [collections, setCollections] = useState<CollectionRecord[]>(initialCollections);
  const [media, setMedia] = useState<StoryMediaRecord[]>(initialMedia);
  const [analytics, setAnalytics] = useState<StoriesAnalyticsReport>(initialAnalytics);
  const [settings, setSettings] = useState<StoriesModuleSettings>(initialSettings);
  const [analyticsDays, setAnalyticsDays] = useState(30);
  const [editorStory, setEditorStory] = useState<StoryItemRecord | null | undefined>(undefined);

  const isSuperadmin = adminRole === 'superadmin';
  const canPublish = isSuperadmin || settings.editor_can_publish;
  const canDelete = isSuperadmin || settings.editor_can_delete;
  const canManageCollections = isSuperadmin || settings.editor_can_manage_collections;

  async function refreshAll(daysOverride = analyticsDays) {
    const [stRes, hlRes, colRes, medRes, anRes] = await Promise.all([
      fetch('/api/admin/stories/items'),
      fetch('/api/admin/stories/highlights'),
      fetch('/api/admin/stories/collections'),
      fetch('/api/admin/stories/media'),
      fetch(`/api/admin/stories/analytics?days=${daysOverride}`),
    ]);
    const [stData, hlData, colData, medData, anData] = await Promise.all([
      stRes.json() as Promise<{ stories?: StoryItemRecord[] }>,
      hlRes.json() as Promise<{ highlights?: HighlightRecord[] }>,
      colRes.json() as Promise<{ collections?: CollectionRecord[] }>,
      medRes.json() as Promise<{ media?: StoryMediaRecord[] }>,
      anRes.json() as Promise<StoriesAnalyticsReport>,
    ]);
    if (stData.stories) setStories(stData.stories);
    if (hlData.highlights) setHighlights(hlData.highlights);
    if (colData.collections) setCollections(colData.collections);
    if (medData.media) setMedia(medData.media);
    if (anData?.summary) setAnalytics(anData);
  }

  async function handleChangeDays(d: number) {
    setAnalyticsDays(d);
    const res = await fetch(`/api/admin/stories/analytics?days=${d}`);
    const data = (await res.json()) as StoriesAnalyticsReport;
    if (data?.summary) setAnalytics(data);
  }

  const tabs: Array<{ id: AdminStoriesTabId; label: string; icon: typeof Sparkles; count?: number }> = [
    { id: 'dashboard', label: 'Дашборд', icon: LayoutDashboard },
    { id: 'stories', label: 'Stories', icon: Sparkles, count: stories.length },
    { id: 'highlights', label: 'Highlights', icon: FolderOpen, count: highlights.length },
    { id: 'collections', label: 'Collections', icon: Layers, count: collections.length },
    { id: 'media', label: 'Медиабиблиотека', icon: ImageIcon, count: media.length },
    { id: 'analytics', label: 'Аналитика', icon: BarChart3 },
    { id: 'settings', label: 'Настройки', icon: Settings },
  ];

  return (
    <div className="space-y-5">
      {/* Заголовок и таб-навигация */}
      <div className="rounded-3xl bg-white border border-[#0F1419]/10 p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-[#0F1419]">Travel Stories &amp; Highlights</h1>
            <p className="text-xs text-[#0F1419]/60 mt-0.5">
              Независимые Stories, постоянные Highlights, тематические серии Collections, фото/MP4-медиа и аналитика.
            </p>
          </div>
          <span className="rounded-full bg-[#007A87]/10 px-3 py-1 text-[11px] font-semibold text-[#007A87]">
            Роль: {isSuperadmin ? 'Administrator' : 'Editor'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 border-t border-[#0F1419]/10 pt-3.5">
          {tabs.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-[#0F1419] text-white shadow-sm'
                    : 'bg-[#0F1419]/5 text-[#0F1419]/75 hover:bg-[#0F1419]/10'
                }`}
              >
                <Icon className={`h-3.5 w-3.5 ${active ? 'text-[#D96B27]' : ''}`} />
                <span>{item.label}</span>
                {item.count !== undefined && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                      active ? 'bg-white/20 text-white' : 'bg-white text-[#0F1419]/70'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Содержимое активной вкладки */}
      {(tab === 'dashboard' || tab === 'analytics') && (
        <StoriesDashboardAnalytics
          analytics={analytics}
          mode={tab}
          days={analyticsDays}
          onChangeDays={handleChangeDays}
          onQuickCreateStory={() => setEditorStory(null)}
          onQuickCreateHighlight={() => setTab('highlights')}
          onQuickCreateCollection={() => setTab('collections')}
          onOpenMedia={() => setTab('media')}
        />
      )}

      {tab === 'stories' && (
        <StoriesListTab
          stories={stories}
          highlights={highlights}
          canPublish={canPublish}
          canDelete={canDelete}
          onCreate={() => setEditorStory(null)}
          onEdit={(s) => setEditorStory(s)}
          onRefresh={() => refreshAll()}
        />
      )}

      {tab === 'highlights' && (
        <HighlightsTab
          highlights={highlights}
          stories={stories}
          countries={countries}
          canPublish={canPublish}
          canDelete={canDelete}
          onRefresh={() => refreshAll()}
        />
      )}

      {tab === 'collections' && (
        <CollectionsTab
          collections={collections}
          stories={stories}
          canManage={canManageCollections}
          canPublish={canPublish}
          canDelete={canDelete}
          onRefresh={() => refreshAll()}
        />
      )}

      {tab === 'media' && (
        <MediaLibraryTab
          media={media}
          canDelete={canDelete}
          maxVideoMb={settings.max_video_mb}
          onRefresh={() => refreshAll()}
        />
      )}

      {tab === 'settings' && (
        <SettingsTab
          settings={settings}
          adminRole={adminRole}
          onUpdated={(next) => setSettings(next)}
        />
      )}

      {editorStory !== undefined && (
        <StoryEditorModal
          initialStory={editorStory}
          highlights={highlights}
          collections={collections}
          mediaLibrary={media}
          countries={countries}
          settings={settings}
          canPublish={canPublish}
          onClose={() => setEditorStory(undefined)}
          onSaved={() => refreshAll()}
        />
      )}
    </div>
  );
}

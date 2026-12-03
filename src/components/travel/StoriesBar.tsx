'use client';

import React from 'react';
import { Layers, Sparkles } from 'lucide-react';
import { I18N, type Lang } from '@/lib/i18n';
import { getStoryRingGradient } from '@/lib/travel-constants';
import type { CollectionRecord, HighlightRecord, StoryItemRecord } from '@/types/stories';

interface Props {
  activeFeed: StoryItemRecord[];
  highlights: HighlightRecord[];
  collections: CollectionRecord[];
  lang: Lang;
  seenFeedIds: number[];
  seenHighlightMap: Record<number, number[]>;
  onOpenFeedStory: (story: StoryItemRecord, index: number, feedList: StoryItemRecord[]) => void;
  onOpenHighlight: (highlight: HighlightRecord) => void;
  onOpenCollection: (collection: CollectionRecord) => void;
}

export default function StoriesBar({
  activeFeed,
  highlights,
  collections,
  lang,
  seenFeedIds,
  seenHighlightMap,
  onOpenFeedStory,
  onOpenHighlight,
  onOpenCollection,
}: Props) {
  const t = I18N[lang];

  // В верхней ленте показываем самостоятельные активные Stories или временные активные истории (с датой окончания),
  // чтобы не дублировать кружки Highlights 1-в-1, но гарантировать показ каждой standalone/акционной Story.
  const feedItemsToShow = activeFeed.filter(
    (s) => s.highlight_ids.length === 0 || Boolean(s.active_until) || s.content_type === 'hot_deal' || s.content_type === 'promotion'
  );

  if (feedItemsToShow.length === 0 && highlights.length === 0 && collections.length === 0) {
    return null;
  }

  return (
    <section
      aria-label={t.storiesTitle}
      className="bg-[#0F1419] border-b border-white/10 text-white"
    >
      <div className="mx-auto max-w-7xl px-4 py-2.5 sm:px-6">
        <div
          style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
          className="flex items-start justify-start sm:justify-center gap-4 sm:gap-5 overflow-x-auto no-scrollbar snap-x"
        >
          {/* Самостоятельные и срочные Stories из активной ленты */}
          {feedItemsToShow.map((story, idx) => {
            const isSeen = seenFeedIds.includes(story.id);
            const title = story.title[lang] || story.title.ru;
            const thumb = story.poster_url || story.media_url;
            return (
              <button
                key={`feed-${story.id}`}
                type="button"
                onClick={() => onOpenFeedStory(story, idx, feedItemsToShow)}
                className="group snap-start shrink-0 flex flex-col items-center gap-1 w-20 text-center"
              >
                <div className="relative">
                  <div
                    style={{
                      width: 60,
                      height: 60,
                      padding: 2.5,
                      borderRadius: '9999px',
                      background: isSeen
                        ? 'rgba(255,255,255,0.22)'
                        : 'linear-gradient(135deg, #D96B27 0%, #F59E0B 100%)',
                    }}
                    className="shrink-0 overflow-hidden transition-transform duration-200 group-hover:scale-105"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={thumb}
                      alt={story.alt_text?.[lang] || title}
                      className="h-full w-full rounded-full object-cover border-2 border-[#0F1419] block"
                    />
                  </div>
                  <span className="absolute -bottom-0.5 left-1/2 -translate-x-1/2 inline-flex items-center gap-0.5 rounded-full bg-[#D96B27] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-white border border-[#0F1419]">
                    <Sparkles className="h-2 w-2" />
                    {t.storiesActiveNow}
                  </span>
                </div>
                <span
                  className={`text-[11px] font-medium leading-tight line-clamp-2 ${
                    isSeen ? 'text-white/55' : 'text-white/95 group-hover:text-white'
                  }`}
                >
                  {title}
                </span>
              </button>
            );
          })}

          {/* Постоянные тематические папки Highlights */}
          {highlights.map((hl) => {
            const localSeenIds = seenHighlightMap[hl.id];
            const localSet = localSeenIds ? new Set(localSeenIds) : null;
            const localHasNew =
              localSet && localSet.size > 0
                ? hl.story_ids.some((sid) => !localSet.has(sid))
                : false;
            const localAllSeen =
              Boolean(localSet && localSet.size > 0) && !localHasNew;

            const hasNew = Boolean(hl.has_new || localHasNew);
            const seen = hasNew ? false : Boolean(hl.seen || localAllSeen);
            const label = hl.title[lang] || hl.title.ru;

            return (
              <button
                key={`hl-${hl.id}`}
                type="button"
                onClick={() => onOpenHighlight(hl)}
                className="group snap-start shrink-0 flex flex-col items-center gap-1 w-20 text-center"
              >
                <div className="relative">
                  <div
                    style={{
                      width: 60,
                      height: 60,
                      padding: 2.5,
                      borderRadius: '9999px',
                      background: hasNew
                        ? 'linear-gradient(135deg, #D96B27 0%, #007A87 100%)'
                        : getStoryRingGradient(hl.accent, seen),
                    }}
                    className="shrink-0 overflow-hidden transition-transform duration-200 group-hover:scale-105"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={hl.cover_url}
                      alt={label}
                      className={`h-full w-full rounded-full object-cover border-2 border-[#0F1419] block transition-opacity ${
                        seen ? 'opacity-75 group-hover:opacity-100' : 'opacity-100'
                      }`}
                    />
                  </div>
                  {hasNew && (
                    <span className="absolute -top-1 -right-1 rounded-full bg-[#D96B27] px-1.5 py-0.5 text-[9px] font-bold text-white border border-[#0F1419] shadow">
                      {t.storiesNewBadge}
                    </span>
                  )}
                </div>
                <span
                  className={`text-[11px] font-medium leading-tight line-clamp-2 ${
                    seen ? 'text-white/60 group-hover:text-white/90' : 'text-white/95 group-hover:text-white'
                  }`}
                >
                  {label}
                </span>
              </button>
            );
          })}

          {/* Опубликованные тематические серии Collections */}
          {collections.map((col) => {
            const title = col.title[lang] || col.title.ru;
            return (
              <button
                key={`col-${col.id}`}
                type="button"
                onClick={() => onOpenCollection(col)}
                className="group snap-start shrink-0 flex items-center gap-2.5 self-center rounded-2xl border border-white/15 bg-white/5 px-3 py-2 text-left hover:border-[#007A87] hover:bg-white/10 transition-all max-w-[190px]"
              >
                {col.cover_url && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={col.cover_url}
                    alt={title}
                    className="h-10 w-10 rounded-xl object-cover shrink-0 border border-white/15"
                  />
                )}
                <div className="min-w-0">
                  <span className="inline-flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider text-[#00A8BA]">
                    <Layers className="h-2.5 w-2.5" />
                    {t.storiesCollectionBadge} · {col.stories_count}
                  </span>
                  <p className="text-[11px] font-semibold text-white/95 truncate group-hover:text-white">
                    {title}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}

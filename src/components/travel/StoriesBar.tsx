'use client';

import React from 'react';
import type { StoryRecord } from '@/types/admin';
import type { Lang } from '@/lib/i18n';
import { getStoryRingGradient } from '@/lib/travel-constants';

interface Props {
  stories: StoryRecord[];
  lang: Lang;
  viewedStoryIds: number[];
  onOpenStory: (story: StoryRecord) => void;
}

export default function StoriesBar({ stories, lang, viewedStoryIds, onOpenStory }: Props) {
  if (stories.length === 0) return null;

  return (
    <section className="bg-[#0F1419] border-b border-white/10 text-white">
      <div className="mx-auto max-w-7xl px-4 py-2 sm:px-6">
        <div
          style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
          className="flex items-start justify-start sm:justify-center gap-4 sm:gap-6 overflow-x-auto no-scrollbar snap-x"
        >
          {stories.map((story) => {
            const seen = viewedStoryIds.includes(story.id);
            const label = story.ring_title[lang] || story.ring_title.ru;
            return (
              <button
                key={story.id}
                onClick={() => onOpenStory(story)}
                className="group snap-start shrink-0 flex flex-col items-center gap-1 w-20 text-center"
              >
                <div
                  style={{
                    width: 60,
                    height: 60,
                    padding: 2.5,
                    borderRadius: '9999px',
                    background: getStoryRingGradient(story.ring_accent, seen),
                  }}
                  className="shrink-0 overflow-hidden transition-transform duration-200 group-hover:scale-105"
                >
                  <img
                    src={story.ring_image_url}
                    alt={label}
                    style={{
                      width: '100%',
                      height: '100%',
                      objectFit: 'cover',
                      borderRadius: '9999px',
                      border: '2px solid #0F1419',
                      display: 'block',
                    }}
                  />
                </div>
                <span className="text-[11px] font-medium text-white/90 leading-tight line-clamp-2 group-hover:text-white">
                  {label}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}

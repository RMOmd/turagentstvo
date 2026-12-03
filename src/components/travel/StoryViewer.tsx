'use client';

import React from 'react';
import { X } from 'lucide-react';
import type { StoryRecord } from '@/types/admin';
import { I18N, type Lang } from '@/lib/i18n';

interface Props {
  story: StoryRecord;
  stories: StoryRecord[];
  activeSlideIdx: number;
  lang: Lang;
  onChangeSlide: (idx: number) => void;
  onSelectStory: (story: StoryRecord, slideIdx: number) => void;
  onApplyFilter: (story: StoryRecord, slideIdx: number) => void;
  onClose: () => void;
}

export default function StoryViewer({
  story,
  stories,
  activeSlideIdx,
  lang,
  onChangeSlide,
  onSelectStory,
  onApplyFilter,
  onClose,
}: Props) {
  const t = I18N[lang];
  const storyIdx = stories.findIndex((s) => s.id === story.id);
  const slides = story.slides.length > 0 ? story.slides : [];
  const safeSlideIdx = Math.min(activeSlideIdx, Math.max(0, slides.length - 1));
  const slide = slides[safeSlideIdx];
  if (!slide) return null;

  const goStory = (delta: number) => {
    if (slides.length > 1) {
      const nextSlide = safeSlideIdx + delta;
      if (nextSlide >= 0 && nextSlide < slides.length) {
        onChangeSlide(nextSlide);
        return;
      }
    }
    const nextStory = stories[(storyIdx + delta + stories.length) % stories.length];
    if (!nextStory) return;
    onSelectStory(nextStory, delta < 0 ? Math.max(0, nextStory.slides.length - 1) : 0);
  };

  const title = slide.title[lang] || slide.title.ru;
  const subtitle = slide.subtitle[lang] || slide.subtitle.ru;
  const badge = slide.badge[lang] || slide.badge.ru;
  const bullets = (slide.bullets?.[lang]?.length ? slide.bullets[lang] : slide.bullets?.ru) ?? [];
  const ctaText = slide.cta_text[lang] || slide.cta_text.ru || t.applyStoryCta;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-sm overflow-hidden rounded-3xl bg-[#0F1419] text-white shadow-2xl border border-white/15"
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ position: 'relative', height: 210, overflow: 'hidden' }}>
          <img
            src={slide.image_url || story.ring_image_url}
            alt={title}
            style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
          />
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background: 'linear-gradient(to bottom, rgba(0,0,0,0.45) 0%, rgba(15,20,25,0.15) 55%, #0F1419 100%)',
              pointerEvents: 'none',
            }}
          />
          <button
            type="button"
            onClick={() => goStory(-1)}
            aria-label="Previous story"
            style={{ position: 'absolute', top: 32, bottom: 0, left: 0, width: '35%', zIndex: 10, background: 'transparent' }}
          />
          <button
            type="button"
            onClick={() => goStory(1)}
            aria-label="Next story"
            style={{ position: 'absolute', top: 32, bottom: 0, right: 0, width: '35%', zIndex: 10, background: 'transparent' }}
          />
          <div
            style={{ position: 'absolute', top: 12, left: 12, right: 12, zIndex: 20 }}
            className="flex items-center gap-1.5"
          >
            {slides.map((sl, i) => (
              <button
                type="button"
                key={sl.id || i}
                onClick={() => onChangeSlide(i)}
                className={`h-1 flex-1 rounded-full transition-colors ${
                  i <= safeSlideIdx ? 'bg-[#D96B27]' : 'bg-white/30'
                }`}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{ position: 'absolute', top: 24, right: 12, zIndex: 30 }}
            className="rounded-full bg-black/55 p-1.5 text-white hover:bg-black/80"
          >
            <X className="h-4 w-4" />
          </button>
          {badge && (
            <span
              style={{ position: 'absolute', bottom: 10, left: 20, zIndex: 20 }}
              className="inline-block rounded-full bg-[#D96B27] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider"
            >
              {badge}
            </span>
          )}
        </div>

        <div className="px-5 pt-2 pb-4 space-y-2.5">
          <h3 className="text-lg font-bold leading-snug">{title}</h3>
          {subtitle && <p className="text-xs text-white/80 leading-relaxed">{subtitle}</p>}
          {bullets.length > 0 && (
            <ul className="space-y-1.5 text-[11px] text-white/90">
              {bullets.map((b) => (
                <li key={b} className="flex items-start gap-2">
                  <span className="text-[#007A87] font-bold shrink-0">•</span>
                  <span>{b}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="p-4 pt-3 flex items-center gap-2 border-t border-white/10">
          <button
            type="button"
            onClick={() => goStory(-1)}
            className="rounded-xl border border-white/15 px-3.5 py-2.5 text-xs font-semibold text-white/85 hover:text-white hover:border-white/40"
            title="Prev"
          >
            ←
          </button>
          <button
            type="button"
            onClick={() => onApplyFilter(story, safeSlideIdx)}
            className="flex-1 rounded-xl bg-[#007A87] py-2.5 text-xs font-semibold text-white hover:bg-[#006470] transition-colors shadow-sm"
          >
            {ctaText} →
          </button>
          <button
            type="button"
            onClick={() => goStory(1)}
            className="rounded-xl border border-white/15 px-3.5 py-2.5 text-xs font-semibold text-white/85 hover:text-white hover:border-white/40"
            title="Next"
          >
            →
          </button>
        </div>
      </div>
    </div>
  );
}

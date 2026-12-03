'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Layers,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { I18N, type Lang } from '@/lib/i18n';
import { sendStoryEventBeacon, sendStoryViewBeacon } from '@/lib/story-viewer-client';
import type { CollectionRecord, HighlightRecord, StoryItemRecord } from '@/types/stories';

export type StoryPlaybackMode = 'highlight' | 'feed' | 'collection';

interface Props {
  mode: StoryPlaybackMode;
  stories: StoryItemRecord[];
  initialIndex?: number;
  highlight?: HighlightRecord | null;
  nextHighlight?: HighlightRecord | null;
  collection?: CollectionRecord | null;
  playerConfig: {
    default_photo_duration: number;
    video_completion_threshold: number;
  };
  lang: Lang;
  viewerId: string;
  sessionId: string;
  onStorySeen: (storyId: number, highlightId?: number | null) => void;
  onSelectNextHighlight?: (nextHighlight: HighlightRecord) => void;
  onCtaAction: (story: StoryItemRecord) => void;
  onClose: () => void;
}

export default function StoryViewer({
  mode,
  stories,
  initialIndex = 0,
  highlight = null,
  nextHighlight = null,
  collection = null,
  playerConfig,
  lang,
  viewerId,
  sessionId,
  onStorySeen,
  onSelectNextHighlight,
  onCtaAction,
  onClose,
}: Props) {
  const t = I18N[lang];
  const [index, setIndex] = useState(() => Math.min(initialIndex, Math.max(0, stories.length - 1)));
  const [progress, setProgress] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isMuted, setIsMuted] = useState(true);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [mediaLoading, setMediaLoading] = useState(false);
  const [mediaError, setMediaError] = useState(false);
  const [mediaRetryKey, setMediaRetryKey] = useState(0);
  const [showEndScreen, setShowEndScreen] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isHoldingRef = useRef(false);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const openedStoriesRef = useRef<Set<number>>(new Set());
  const completedStoriesRef = useRef<Set<number>>(new Set());
  const prevActiveElRef = useRef<HTMLElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const currentStory = stories[index];

  // Блокировка прокрутки фона + восстановление фокуса
  useEffect(() => {
    prevActiveElRef.current = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    containerRef.current?.focus();

    return () => {
      document.body.style.overflow = prevOverflow;
      prevActiveElRef.current?.focus?.();
    };
  }, []);

  // Аналитика открытия Story (с дедупликацией в сессии плеера)
  useEffect(() => {
    if (!currentStory || showEndScreen) return;
    if (!openedStoriesRef.current.has(currentStory.id)) {
      openedStoriesRef.current.add(currentStory.id);
      onStorySeen(currentStory.id, highlight?.id ?? null);
      sendStoryViewBeacon({
        storyId: currentStory.id,
        viewerId,
        sessionId,
        completed: false,
        completionPercentage: 10,
        highlightId: highlight?.id ?? null,
      });
      sendStoryEventBeacon({
        eventType: 'story_open',
        viewerId,
        sessionId,
        storyId: currentStory.id,
        highlightId: highlight?.id ?? null,
        collectionId: collection?.id ?? null,
      });
    }
  }, [currentStory, showEndScreen, highlight?.id, collection?.id, viewerId, sessionId, onStorySeen]);

  const markStoryCompleted = useCallback(
    (story: StoryItemRecord, pct = 100) => {
      if (completedStoriesRef.current.has(story.id)) return;
      completedStoriesRef.current.add(story.id);
      sendStoryViewBeacon({
        storyId: story.id,
        viewerId,
        sessionId,
        completed: true,
        completionPercentage: pct,
        highlightId: highlight?.id ?? null,
      });
      sendStoryEventBeacon({
        eventType: 'story_view_complete',
        viewerId,
        sessionId,
        storyId: story.id,
        highlightId: highlight?.id ?? null,
        collectionId: collection?.id ?? null,
      });
    },
    [viewerId, sessionId, highlight?.id, collection?.id]
  );

  const finishCurrentOrAdvance = useCallback(
    (fromAutoEnd = false) => {
      if (!currentStory) return;
      if (fromAutoEnd) {
        markStoryCompleted(currentStory, 100);
      } else if (!completedStoriesRef.current.has(currentStory.id)) {
        sendStoryEventBeacon({
          eventType: 'story_skip',
          viewerId,
          sessionId,
          storyId: currentStory.id,
          highlightId: highlight?.id ?? null,
          collectionId: collection?.id ?? null,
        });
      }

      if (index < stories.length - 1) {
        if (!fromAutoEnd) {
          sendStoryEventBeacon({
            eventType: 'story_next',
            viewerId,
            sessionId,
            storyId: currentStory.id,
            highlightId: highlight?.id ?? null,
            collectionId: collection?.id ?? null,
          });
        }
        setIndex((i) => i + 1);
        setProgress(0);
        setMediaError(false);
        setAutoplayBlocked(false);
        setIsPaused(false);
        return;
      }

      // Конец подборки или серии — НИКАКОГО автоматического перехода в другой Highlight!
      if (mode === 'highlight') {
        sendStoryEventBeacon({
          eventType: 'highlight_complete',
          viewerId,
          sessionId,
          highlightId: highlight?.id ?? null,
          storyId: currentStory.id,
        });
        setShowEndScreen(true);
        setProgress(100);
        return;
      }

      if (mode === 'collection') {
        sendStoryEventBeacon({
          eventType: 'collection_complete',
          viewerId,
          sessionId,
          collectionId: collection?.id ?? null,
          storyId: currentStory.id,
        });
        setShowEndScreen(true);
        setProgress(100);
        return;
      }

      onClose();
    },
    [
      currentStory,
      index,
      stories.length,
      mode,
      markStoryCompleted,
      viewerId,
      sessionId,
      highlight?.id,
      collection?.id,
      onClose,
    ]
  );

  const goPrevious = useCallback(() => {
    if (showEndScreen) {
      setShowEndScreen(false);
      setProgress(0);
      setIsPaused(false);
      return;
    }
    if (!currentStory) return;
    sendStoryEventBeacon({
      eventType: 'story_previous',
      viewerId,
      sessionId,
      storyId: currentStory.id,
      highlightId: highlight?.id ?? null,
      collectionId: collection?.id ?? null,
    });
    if (index > 0) {
      setIndex((i) => i - 1);
    }
    setProgress(0);
    setMediaError(false);
    setAutoplayBlocked(false);
    setIsPaused(false);
  }, [showEndScreen, currentStory, index, viewerId, sessionId, highlight?.id, collection?.id]);

  // Фото-таймер (для image stories) + уважение visibilitychange
  useEffect(() => {
    if (!currentStory || currentStory.media_type !== 'image' || isPaused || showEndScreen || mediaError) {
      return;
    }
    const reducedMotion =
      typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const durationMs =
      Math.max(3, currentStory.photo_duration_seconds || playerConfig.default_photo_duration || 6) * 1000;

    let elapsed = (progress / 100) * durationMs;
    let lastTs = performance.now();
    const interval = setInterval(() => {
      if (document.visibilityState === 'hidden') {
        lastTs = performance.now();
        return;
      }
      const now = performance.now();
      elapsed += now - lastTs;
      lastTs = now;
      const pct = Math.min(100, (elapsed / durationMs) * 100);
      setProgress(reducedMotion ? pct : pct);
      if (pct >= 100) {
        clearInterval(interval);
        finishCurrentOrAdvance(true);
      }
    }, 50);

    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentStory?.id, currentStory?.media_type, isPaused, showEndScreen, mediaError, playerConfig.default_photo_duration, finishCurrentOrAdvance]);

  // Синхронизация play/pause видео + пауза при сворачивании вкладки
  useEffect(() => {
    const syncVideoPlayback = () => {
      const vid = videoRef.current;
      if (!vid) return;
      if (document.visibilityState === 'hidden' || isPaused || showEndScreen) {
        vid.pause();
      } else {
        const playPromise = vid.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch(() => {
            setAutoplayBlocked(true);
            setIsPaused(true);
          });
        }
      }
    };

    syncVideoPlayback();
    document.addEventListener('visibilitychange', syncVideoPlayback);
    return () => document.removeEventListener('visibilitychange', syncVideoPlayback);
  }, [currentStory?.id, isPaused, showEndScreen, mediaRetryKey]);

  // Клавиатурная навигация (Escape / Left / Right / Space)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        finishCurrentOrAdvance(false);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goPrevious();
      } else if (e.key === ' ') {
        e.preventDefault();
        setIsPaused((p) => {
          const next = !p;
          if (currentStory) {
            sendStoryEventBeacon({
              eventType: next ? 'story_pause' : 'story_resume',
              viewerId,
              sessionId,
              storyId: currentStory.id,
              highlightId: highlight?.id ?? null,
            });
          }
          return next;
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, finishCurrentOrAdvance, goPrevious, currentStory, viewerId, sessionId, highlight?.id]);

  if (!currentStory) return null;

  const title = currentStory.title[lang] || currentStory.title.ru;
  const subtitle = currentStory.subtitle[lang] || currentStory.subtitle.ru;
  const description = currentStory.description[lang] || currentStory.description.ru;
  const badge = currentStory.badge[lang] || currentStory.badge.ru;
  const bullets =
    (currentStory.bullets?.[lang]?.length ? currentStory.bullets[lang] : currentStory.bullets?.ru) ?? [];
  const ctaLabel = currentStory.cta_label[lang] || currentStory.cta_label.ru || t.applyStoryCta;
  const offerTitle = currentStory.offer_title?.[lang] || currentStory.offer_title?.ru || '';

  const headerContextTitle =
    mode === 'highlight' && highlight
      ? highlight.title[lang] || highlight.title.ru
      : mode === 'collection' && collection
        ? `${collection.title[lang] || collection.title.ru} · ${index + 1}/${stories.length}`
        : t.storiesActiveNow;

  const offerExpired = Boolean(currentStory.offer_expired);
  const showCommercialCard =
    !offerExpired && (currentStory.offer_price != null || Boolean(offerTitle));
  const hotelUnavailable =
    Boolean(currentStory.hotel_id) && currentStory.cta_available === false;

  const handlePointerDown = () => {
    isHoldingRef.current = false;
    holdTimerRef.current = setTimeout(() => {
      isHoldingRef.current = true;
      setIsPaused(true);
    }, 180);
  };

  const handlePointerUp = () => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (isHoldingRef.current) {
      setIsPaused(false);
    }
  };

  return (
    <div
      ref={containerRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={headerContextTitle}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-0 sm:p-4 outline-none"
      onClick={onClose}
    >
      <div
        className="relative w-full h-full sm:h-auto sm:max-h-[92vh] sm:max-w-[410px] sm:aspect-[9/16] overflow-hidden sm:rounded-3xl bg-[#0F1419] text-white shadow-2xl border-0 sm:border sm:border-white/15 flex flex-col justify-between"
        onClick={(e) => e.stopPropagation()}
        onTouchStart={(e) => {
          const touch = e.touches[0];
          if (touch) touchStartRef.current = { x: touch.clientX, y: touch.clientY };
        }}
        onTouchEnd={(e) => {
          const start = touchStartRef.current;
          const touch = e.changedTouches[0];
          touchStartRef.current = null;
          if (!start || !touch) return;
          const dx = touch.clientX - start.x;
          const dy = touch.clientY - start.y;
          if (dy > 85 && Math.abs(dy) > Math.abs(dx)) {
            onClose();
          } else if (dx < -55 && Math.abs(dx) > Math.abs(dy)) {
            finishCurrentOrAdvance(false);
          } else if (dx > 55 && Math.abs(dx) > Math.abs(dy)) {
            goPrevious();
          }
        }}
      >
        {/* Медиа-слой */}
        {!showEndScreen && (
          <div className="absolute inset-0 bg-[#0F1419]">
            {mediaError ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center bg-[#0F1419] z-20">
                <AlertCircle className="h-9 w-9 text-[#D96B27]" />
                <p className="text-sm font-semibold text-white/90">{t.storiesMediaRetry}</p>
                <button
                  type="button"
                  onClick={() => {
                    setMediaError(false);
                    setMediaLoading(true);
                    setMediaRetryKey((k) => k + 1);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full bg-white text-[#0F1419] px-4 py-2 text-xs font-bold"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {t.storiesRetryBtn}
                </button>
              </div>
            ) : currentStory.media_type === 'video' ? (
              <video
                key={`vid-${currentStory.id}-${mediaRetryKey}`}
                ref={videoRef}
                src={currentStory.media_url}
                poster={currentStory.poster_url || undefined}
                muted={isMuted}
                playsInline
                autoPlay
                preload="auto"
                onLoadStart={() => setMediaLoading(true)}
                onCanPlay={() => setMediaLoading(false)}
                onWaiting={() => setMediaLoading(true)}
                onPlaying={() => {
                  setMediaLoading(false);
                  setAutoplayBlocked(false);
                }}
                onError={() => {
                  setMediaLoading(false);
                  setMediaError(true);
                }}
                onTimeUpdate={(e) => {
                  const vid = e.currentTarget;
                  if (!vid.duration || !Number.isFinite(vid.duration)) return;
                  const pct = Math.min(100, (vid.currentTime / vid.duration) * 100);
                  setProgress(pct);
                  if (pct >= playerConfig.video_completion_threshold) {
                    markStoryCompleted(currentStory, Math.round(pct));
                  }
                }}
                onEnded={() => finishCurrentOrAdvance(true)}
                style={{
                  objectPosition: `${currentStory.focal_point_x ?? 50}% ${currentStory.focal_point_y ?? 50}%`,
                }}
                className="h-full w-full object-cover"
              />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={`img-${currentStory.id}-${mediaRetryKey}`}
                src={currentStory.media_url}
                alt={currentStory.alt_text?.[lang] || title}
                onError={() => setMediaError(true)}
                style={{
                  objectPosition: `${currentStory.focal_point_x ?? 50}% ${currentStory.focal_point_y ?? 50}%`,
                }}
                className="h-full w-full object-cover block"
              />
            )}

            {/* Контрастная градиентная вуаль */}
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                background:
                  'linear-gradient(to bottom, rgba(10,14,18,0.65) 0%, rgba(10,14,18,0.12) 32%, rgba(10,14,18,0.28) 58%, rgba(10,14,18,0.94) 100%)',
              }}
            />

            {mediaLoading && !mediaError && (
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10">
                <Loader2 className="h-8 w-8 animate-spin text-white/80" />
              </div>
            )}

            {autoplayBlocked && currentStory.media_type === 'video' && !mediaError && (
              <button
                type="button"
                onClick={() => {
                  setAutoplayBlocked(false);
                  setIsPaused(false);
                  videoRef.current?.play().catch(() => undefined);
                }}
                className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-black/40"
              >
                <span className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-white text-[#0F1419] shadow-xl">
                  <Play className="h-6 w-6 fill-current ml-0.5" />
                </span>
                <span className="text-xs font-semibold text-white">{t.storiesTapPlay}</span>
              </button>
            )}
          </div>
        )}

        {/* Верхняя панель: сегменты прогресса + контекст + управление */}
        <div
          className="relative z-30 px-3.5 pt-[max(12px,env(safe-area-inset-top))] space-y-2.5"
        >
          <div className="flex items-center gap-1.5">
            {stories.map((st, i) => {
              const fill =
                showEndScreen || i < index ? 100 : i === index ? progress : 0;
              return (
                <button
                  key={st.id}
                  type="button"
                  aria-label={`Story ${i + 1}`}
                  onClick={() => {
                    setShowEndScreen(false);
                    setIndex(i);
                    setProgress(0);
                    setMediaError(false);
                    setIsPaused(false);
                  }}
                  className="h-1 flex-1 rounded-full bg-white/30 overflow-hidden"
                >
                  <div
                    className="h-full bg-[#D96B27] transition-[width] duration-75"
                    style={{ width: `${fill}%` }}
                  />
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              {highlight?.cover_url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={highlight.cover_url}
                  alt={headerContextTitle}
                  className="h-7 w-7 rounded-full object-cover border border-white/25 shrink-0"
                />
              )}
              {mode === 'collection' && (
                <Layers className="h-4 w-4 text-[#00A8BA] shrink-0" />
              )}
              <span className="text-xs font-semibold text-white/95 truncate">
                {headerContextTitle}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {!showEndScreen && currentStory.media_type === 'video' && (
                <button
                  type="button"
                  aria-label={isMuted ? t.storiesUnmute : t.storiesMute}
                  onClick={() => setIsMuted((m) => !m)}
                  className="rounded-full bg-black/50 p-1.5 text-white hover:bg-black/75 transition-colors"
                >
                  {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                </button>
              )}
              {!showEndScreen && (
                <button
                  type="button"
                  aria-label={isPaused ? t.storiesResume : t.storiesPause}
                  onClick={() => setIsPaused((p) => !p)}
                  className="rounded-full bg-black/50 p-1.5 text-white hover:bg-black/75 transition-colors"
                >
                  {isPaused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
                </button>
              )}
              <button
                type="button"
                aria-label={t.storiesClose}
                onClick={onClose}
                className="rounded-full bg-black/50 p-1.5 text-white hover:bg-black/75 transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Невидимые зоны тапа (назад 30% / вперёд 70% + hold-to-pause) */}
        {!showEndScreen && !mediaError && (
          <div className="absolute inset-x-0 top-20 bottom-44 z-20 flex">
            <div
              role="button"
              tabIndex={-1}
              aria-label="Previous"
              onPointerDown={handlePointerDown}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onClick={() => {
                if (!isHoldingRef.current) goPrevious();
              }}
              className="w-[32%] h-full cursor-pointer"
            />
            <div
              role="button"
              tabIndex={-1}
              aria-label="Next"
              onPointerDown={handlePointerDown}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onClick={() => {
                if (!isHoldingRef.current) finishCurrentOrAdvance(false);
              }}
              className="w-[68%] h-full cursor-pointer"
            />
          </div>
        )}

        {/* Стрелки навигации на десктопе по краям внутри карточки */}
        {!showEndScreen && index > 0 && (
          <button
            type="button"
            onClick={goPrevious}
            aria-label="Previous"
            className="hidden sm:flex absolute left-2 top-1/2 -translate-y-1/2 z-30 h-8 w-8 items-center justify-center rounded-full bg-black/40 text-white/80 hover:bg-black/70 hover:text-white"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
        )}
        {!showEndScreen && (
          <button
            type="button"
            onClick={() => finishCurrentOrAdvance(false)}
            aria-label="Next"
            className="hidden sm:flex absolute right-2 top-1/2 -translate-y-1/2 z-30 h-8 w-8 items-center justify-center rounded-full bg-black/40 text-white/80 hover:bg-black/70 hover:text-white"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        )}

        {/* Финальный экран подборки — БЕЗ автоперехода в следующую папку */}
        {showEndScreen ? (
          <div className="relative z-30 flex-1 flex flex-col items-center justify-center px-6 text-center gap-5">
            <div className="h-16 w-16 rounded-full bg-[#007A87]/20 border border-[#007A87]/50 flex items-center justify-center">
              <CheckCircle2 className="h-8 w-8 text-[#00A8BA]" />
            </div>
            <div className="space-y-1.5">
              <p className="text-xs font-bold uppercase tracking-wider text-white/60">
                {headerContextTitle}
              </p>
              <h3 className="text-lg font-bold text-white">{t.storiesEndTitle}</h3>
            </div>
            <div className="w-full space-y-2.5 max-w-xs">
              {mode === 'highlight' && nextHighlight && onSelectNextHighlight && (
                <button
                  type="button"
                  onClick={() => onSelectNextHighlight(nextHighlight)}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#007A87] px-5 py-3 text-xs font-bold text-white hover:bg-[#0095A5] transition-colors shadow-lg"
                >
                  <span className="truncate">
                    {t.storiesNextHighlight} {nextHighlight.title[lang] || nextHighlight.title.ru}
                  </span>
                  <ArrowRight className="h-4 w-4 shrink-0" />
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="w-full rounded-full border border-white/25 bg-white/10 px-5 py-2.5 text-xs font-semibold text-white hover:bg-white/20 transition-colors"
              >
                {t.storiesClose}
              </button>
            </div>
          </div>
        ) : (
          /* Текст, коммерческий блок и CTA-кнопка */
          <div
            className={`relative z-30 px-4 pb-[max(20px,env(safe-area-inset-bottom))] space-y-3 ${
              currentStory.text_position === 'top'
                ? 'mb-auto pt-4'
                : currentStory.text_position === 'center'
                  ? 'my-auto'
                  : 'mt-auto'
            }`}
          >
            {badge && (
              <span className="inline-block rounded-full bg-[#007A87]/90 px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-white">
                {badge}
              </span>
            )}

            <div className="space-y-1">
              <h3 className="text-lg font-bold leading-snug text-white">{title}</h3>
              {subtitle && <p className="text-xs text-white/80 leading-relaxed">{subtitle}</p>}
              {description && (!bullets || bullets.length === 0) && (
                <p className="text-xs text-white/85 leading-relaxed line-clamp-4">{description}</p>
              )}
            </div>

            {bullets.length > 0 && (
              <ul className="space-y-1 text-xs text-white/90">
                {bullets.slice(0, 4).map((b, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#D96B27]" />
                    <span>{b}</span>
                  </li>
                ))}
              </ul>
            )}

            {offerExpired && (
              <div className="rounded-xl bg-amber-500/20 border border-amber-400/35 px-3 py-2 text-[11px] font-medium text-amber-100">
                {t.storiesOfferExpired}
              </div>
            )}

            {hotelUnavailable && (
              <div className="rounded-xl bg-white/10 border border-white/20 px-3 py-2 text-[11px] font-medium text-white/75">
                {t.storiesHotelUnavailable}
              </div>
            )}

            {showCommercialCard && (
              <div className="rounded-2xl bg-white/12 backdrop-blur-md border border-white/15 px-3.5 py-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  {offerTitle && <p className="text-xs font-semibold text-white truncate">{offerTitle}</p>}
                  <p className="text-[11px] text-white/75">
                    {currentStory.offer_nights ? `${currentStory.offer_nights} ${t.storiesNightsLabel}` : ''}
                    {currentStory.offer_guests ? ` · ${currentStory.offer_guests} ${t.storiesGuestsLabel}` : ''}
                    {currentStory.offer_board ? ` · ${currentStory.offer_board}` : ''}
                  </p>
                </div>
                {currentStory.offer_price != null && (
                  <span className="shrink-0 rounded-xl bg-[#D96B27] px-2.5 py-1 text-xs font-bold text-white">
                    {currentStory.offer_price} {currentStory.offer_currency || 'EUR'}
                  </span>
                )}
              </div>
            )}

            {currentStory.cta_type !== 'none' && currentStory.cta_available !== false && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  sendStoryEventBeacon({
                    eventType: 'story_cta_click',
                    viewerId,
                    sessionId,
                    storyId: currentStory.id,
                    highlightId: highlight?.id ?? null,
                    collectionId: collection?.id ?? null,
                    metadata: { cta_type: currentStory.cta_type },
                  });
                  onCtaAction(currentStory);
                }}
                className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-white text-[#0F1419] py-2.5 px-4 text-xs font-bold hover:bg-[#FAF8F4] transition-colors shadow-lg"
              >
                <span>{ctaLabel}</span>
                {currentStory.cta_type === 'external_url' && <ExternalLink className="h-3.5 w-3.5" />}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

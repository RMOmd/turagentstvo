'use client';

import type { StoryEventType } from '@/types/stories';

const VIEWER_ID_KEY = 'aero_story_viewer_id_v2';
const SEEN_HIGHLIGHTS_KEY = 'aero_seen_highlights_v2';
const SEEN_FEED_STORIES_KEY = 'aero_seen_feed_stories_v2';
const SESSION_ID_KEY = 'aero_story_session_v2';

function fallbackUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `v-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function getOrCreateViewerId(): string {
  if (typeof window === 'undefined') return 'ssr-viewer';
  try {
    const existing = window.localStorage.getItem(VIEWER_ID_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,80}$/.test(existing)) return existing;
    const next = fallbackUuid();
    window.localStorage.setItem(VIEWER_ID_KEY, next);
    return next;
  } catch {
    return fallbackUuid();
  }
}

export function getOrCreateSessionId(): string {
  if (typeof window === 'undefined') return 'ssr-session';
  try {
    const existing = window.sessionStorage.getItem(SESSION_ID_KEY);
    if (existing) return existing;
    const next = fallbackUuid();
    window.sessionStorage.setItem(SESSION_ID_KEY, next);
    return next;
  } catch {
    return fallbackUuid();
  }
}

export function readLocalSeenHighlights(): Record<number, number[]> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(SEEN_HIGHLIGHTS_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<number, number[]>;
  } catch {
    return {};
  }
}

export function markLocalHighlightStorySeen(highlightId: number, storyId: number): Record<number, number[]> {
  const map = readLocalSeenHighlights();
  const prev = new Set((map[highlightId] ?? []).map(Number));
  prev.add(storyId);
  const next = { ...map, [highlightId]: Array.from(prev) };
  try {
    window.localStorage.setItem(SEEN_HIGHLIGHTS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota
  }
  return next;
}

export function readLocalSeenFeedStories(): number[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SEEN_FEED_STORIES_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw) as unknown;
    return Array.isArray(arr) ? arr.map(Number).filter((n) => Number.isFinite(n)) : [];
  } catch {
    return [];
  }
}

export function markLocalFeedStorySeen(storyId: number): number[] {
  const prev = new Set(readLocalSeenFeedStories());
  prev.add(storyId);
  const next = Array.from(prev);
  try {
    window.localStorage.setItem(SEEN_FEED_STORIES_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function sendStoryViewBeacon(input: {
  storyId: number;
  viewerId: string;
  sessionId: string;
  completed?: boolean;
  completionPercentage?: number;
  highlightId?: number | null;
}): void {
  fetch(`/api/stories/${input.storyId}/view`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    keepalive: true,
    body: JSON.stringify({
      viewerId: input.viewerId,
      sessionId: input.sessionId,
      completed: Boolean(input.completed),
      completionPercentage: input.completionPercentage ?? (input.completed ? 100 : 10),
      highlightId: input.highlightId ?? null,
    }),
  }).catch(() => undefined);
}

export function sendHighlightViewBeacon(input: {
  highlightId: number;
  viewerId: string;
  seenStoryIds: number[];
  lastSeenStoryId?: number | null;
}): void {
  fetch(`/api/highlights/${input.highlightId}/view`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    keepalive: true,
    body: JSON.stringify({
      viewerId: input.viewerId,
      seenStoryIds: input.seenStoryIds,
      lastSeenStoryId: input.lastSeenStoryId ?? null,
    }),
  }).catch(() => undefined);
}

export function sendStoryEventBeacon(input: {
  eventType: StoryEventType;
  viewerId: string;
  sessionId: string;
  storyId?: number | null;
  highlightId?: number | null;
  collectionId?: number | null;
  metadata?: Record<string, unknown>;
}): void {
  const idSegment = input.storyId && input.storyId > 0 ? input.storyId : 'global';
  fetch(`/api/stories/${idSegment}/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    keepalive: true,
    body: JSON.stringify({
      eventType: input.eventType,
      viewerId: input.viewerId,
      sessionId: input.sessionId,
      storyId: input.storyId ?? null,
      highlightId: input.highlightId ?? null,
      collectionId: input.collectionId ?? null,
      metadata: input.metadata ?? {},
    }),
  }).catch(() => undefined);
}

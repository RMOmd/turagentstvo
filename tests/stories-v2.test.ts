import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getDb, resetDbForTests } from '@/lib/db';
import { ensureAdminSeeded, resetAdminSeedCheckForTests } from '@/lib/admin/session-core';
import { detectStoryMediaMagicBytes } from '@/lib/uploads';
import {
  addStoryToCollectionV2,
  addStoryToHighlightV2,
  checkStoryPermission,
  createCollectionV2,
  createHighlightV2,
  createStoryV2,
  deleteCollectionV2,
  deleteHighlightV2,
  deleteStoryMedia,
  getCollectionV2ById,
  getHighlightV2ById,
  getPublicActiveFeed,
  getStoriesAnalyticsReport,
  getStoriesModuleSettings,
  getStoryV2ById,
  listHighlightsV2,
  recordHighlightView,
  recordStoryEvent,
  recordStoryView,
  registerStoryMedia,
  removeStoryFromHighlightV2,
  reorderHighlightsV2,
  reorderHighlightStoriesV2,
  safeStoryActionUrl,
  updateStoriesModuleSettings,
  updateStoryV2,
} from '@/lib/stories-v2-repo';

let tempDir = '';
let prevDbPath: string | undefined;
let prevUploadsDir: string | undefined;

function insertHotel(opts: { name: string; status: 'published' | 'draft'; is_closed?: number }): number {
  const db = getDb();
  const res = db
    .prepare(
      `INSERT INTO hotels (
        slug, name, country, country_code, region, city, stars, price_tier,
        base_price_night_rub, lat, lng, beach_surface, vibe_tags,
        food_score, beach_score, sea_distance_m, history_distance_km,
        kids_score, quiet_score, overall_score, agent_summary, needs_rescore,
        status, data_quality, is_closed, updated_at
      ) VALUES (?, ?, 'Турция', 'TR', 'Средиземноморье', 'Кемер', 5, 'luxury', 15000, 36.6, 30.5, 'sand', '[]', 9.2, 9.0, 50, 1.0, 9.0, 8.8, 9.2, '{}', 0, ?, 'complete', ?, ?)`
    )
    .run(
      `hotel-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      opts.name,
      opts.status,
      opts.is_closed ?? 0,
      new Date().toISOString()
    );
  return Number(res.lastInsertRowid);
}

test.before(() => {
  prevDbPath = process.env.DB_PATH;
  prevUploadsDir = process.env.UPLOADS_DIR;
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aeroroute-stories-v2-'));
  process.env.DB_PATH = path.join(tempDir, 'test.db');
  process.env.UPLOADS_DIR = path.join(tempDir, 'uploads');
  resetAdminSeedCheckForTests();
  resetDbForTests();
  ensureAdminSeeded();
});

test.after(() => {
  resetDbForTests();
  if (prevDbPath === undefined) delete process.env.DB_PATH;
  else process.env.DB_PATH = prevDbPath;
  if (prevUploadsDir === undefined) delete process.env.UPLOADS_DIR;
  else process.env.UPLOADS_DIR = prevUploadsDir;
  if (tempDir) fs.rmSync(tempDir, { recursive: true, force: true });
});

test('Migration v3 tables, settings, and default seed exist cleanly', () => {
  const db = getDb();
  const tables = (
    db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as Array<{ name: string }>
  ).map((r) => r.name);

  for (const required of [
    'stories',
    'highlights',
    'highlight_stories',
    'collections',
    'collection_stories',
    'story_media',
    'story_views',
    'highlight_views',
    'story_events',
    'stories_module_settings',
  ]) {
    assert.ok(tables.includes(required), `Missing table ${required}`);
  }

  const highlights = listHighlightsV2({ forPublic: true });
  assert.ok(highlights.length >= 5, 'Should expose 5 default highlights publicly');
});

test('Standalone story, expiration from feed while staying in Highlight, and HTML cleanText', () => {
  const hl = createHighlightV2(
    {
      title: { ru: 'Турция &amp; Пляжи', ro: 'Turcia', en: 'Turkey &amp; Beaches' },
      cover_url: 'https://example.com/turkey.jpg',
      status: 'published',
      sort_order: 10,
    },
    null
  );
  assert.equal(hl.title.ru, 'Турция & Пляжи');

  // Пустой highlight не должен отображаться на публичной витрине
  assert.equal(
    listHighlightsV2({ forPublic: true }).some((h) => h.id === hl.id),
    false,
    'Empty highlight must stay hidden publicly'
  );

  // Самостоятельная story без Highlight
  const standalone = createStoryV2(
    {
      title: { ru: 'Горящий &quot;Кишинёв&quot;&nbsp;RMO', ro: 'Hot RMO', en: 'Hot RMO' },
      media_type: 'image',
      media_url: 'https://example.com/standalone.jpg',
      status: 'published',
      show_in_active_feed: 1,
      priority: 1,
      highlight_ids: [],
    },
    null
  );
  assert.equal(standalone.title.ru, 'Горящий "Кишинёв" RMO');
  assert.deepEqual(standalone.highlight_ids, []);

  // Черновик не попадает в публичную ленту
  const draftStory = createStoryV2(
    {
      title: { ru: 'Черновик' },
      media_url: 'https://example.com/draft.jpg',
      status: 'draft',
      show_in_active_feed: 1,
    },
    null
  );
  assert.equal(getStoryV2ById(draftStory.id, { forPublic: true }), null);

  // Story с истёкшим active_until исчезает из активной ленты, но остаётся внутри Highlight
  const yesterday = new Date(Date.now() - 2 * 86400_000).toISOString().slice(0, 10);
  const expiredFeedStory = createStoryV2(
    {
      title: { ru: 'Архивный слайд в подборке' },
      media_url: 'https://example.com/hl-stay.jpg',
      status: 'published',
      show_in_active_feed: 1,
      active_from: '2025-01-01',
      active_until: yesterday,
      highlight_ids: [hl.id],
    },
    null
  );

  const feed = getPublicActiveFeed();
  assert.ok(feed.some((s) => s.id === standalone.id), 'Standalone published story is in Active Feed');
  assert.ok(!feed.some((s) => s.id === expiredFeedStory.id), 'Expired story leaves Active Feed');

  const hlPublic = getHighlightV2ById(hl.id, { forPublic: true });
  assert.ok(hlPublic, 'Highlight with visible story appears publicly');
  assert.ok(
    hlPublic.stories.some((s) => s.id === expiredFeedStory.id),
    'Story remains inside permanent Highlight after Active Feed expiration'
  );
});

test('Independence & ordering: Highlight/Collection detach or delete never deletes Stories', () => {
  const s1 = createStoryV2(
    { title: { ru: 'Слайд 1' }, media_url: 'https://example.com/s1.jpg', status: 'published' },
    null
  );
  const s2 = createStoryV2(
    { title: { ru: 'Слайд 2' }, media_url: 'https://example.com/s2.jpg', status: 'published' },
    null
  );

  const hA = createHighlightV2({ title: { ru: 'Папка A' }, cover_url: 'https://example.com/a.jpg', status: 'published', sort_order: 200 }, null);
  const hB = createHighlightV2({ title: { ru: 'Папка B' }, cover_url: 'https://example.com/b.jpg', status: 'published', sort_order: 210 }, null);
  addStoryToHighlightV2(hA.id, s1.id);
  addStoryToHighlightV2(hA.id, s2.id);
  addStoryToHighlightV2(hB.id, s1.id);

  // Перестановка слайдов в hA
  reorderHighlightStoriesV2(hA.id, [s2.id, s1.id]);
  const reloadedA = getHighlightV2ById(hA.id)!;
  assert.deepEqual(reloadedA.stories.map((x) => x.id), [s2.id, s1.id]);

  // Перестановка Highlights hB перед hA
  const allHl = listHighlightsV2();
  const reordered = reorderHighlightsV2([hB.id, hA.id, ...allHl.filter((h) => h.id !== hA.id && h.id !== hB.id).map((h) => h.id)], null);
  assert.equal(reordered[0].id, hB.id);
  assert.equal(reordered[1].id, hA.id);

  // Отвязка и удаление папки НЕ удаляют s1/s2
  removeStoryFromHighlightV2(hA.id, s1.id);
  assert.ok(getStoryV2ById(s1.id), 'Detached story remains in DB');
  assert.ok(getStoryV2ById(s1.id)!.highlight_ids.includes(hB.id), 'Remains in hB');

  deleteHighlightV2(hB.id);
  assert.ok(getStoryV2ById(s1.id), 'Deleting Highlight never deletes Story');

  // Collections последовательность и независимость
  const col = createCollectionV2({ title: { ru: 'Неделя в Турции' }, cover_url: 'https://example.com/c.jpg', status: 'published' }, null);
  addStoryToCollectionV2(col.id, s1.id);
  addStoryToCollectionV2(col.id, s2.id);
  const colPub = getCollectionV2ById(col.id, { forPublic: true })!;
  assert.equal(colPub.stories.length, 2);

  deleteCollectionV2(col.id);
  assert.ok(getStoryV2ById(s1.id), 'Deleting Collection never deletes Story');
});

test('Highlight seen / unseen / new-content detection per viewer without cover reset', () => {
  const viewerA = 'viewer-aaa-11111';
  const viewerB = 'viewer-bbb-22222';

  const st1 = createStoryV2(
    { title: { ru: 'Кадр 1' }, media_url: 'https://example.com/v1.jpg', status: 'published' },
    null
  );
  const hl = createHighlightV2(
    { title: { ru: 'Seen Test' }, cover_url: 'https://example.com/seen-cover.jpg', status: 'published', sort_order: 1 },
    null
  );
  addStoryToHighlightV2(hl.id, st1.id);

  // До просмотра
  let forA = listHighlightsV2({ forPublic: true, viewerId: viewerA }).find((h) => h.id === hl.id)!;
  assert.equal(forA.seen, false);
  assert.equal(forA.has_new, false);

  // После просмотра viewerA
  recordHighlightView({ highlightId: hl.id, viewerId: viewerA, seenStoryIds: [st1.id], lastSeenStoryId: st1.id });
  forA = listHighlightsV2({ forPublic: true, viewerId: viewerA }).find((h) => h.id === hl.id)!;
  const forB = listHighlightsV2({ forPublic: true, viewerId: viewerB }).find((h) => h.id === hl.id)!;
  assert.equal(forA.seen, true);
  assert.equal(forA.has_new, false);
  assert.equal(forB.seen, false, 'Different viewer must remain unseen');

  // Добавление новой story в тот же Highlight включает has_new для viewerA
  const st2 = createStoryV2(
    { title: { ru: 'Новый кадр 2' }, media_url: 'https://example.com/v2.jpg', status: 'published', highlight_ids: [hl.id] },
    null
  );
  forA = listHighlightsV2({ forPublic: true, viewerId: viewerA }).find((h) => h.id === hl.id)!;
  assert.equal(forA.has_new, true, 'New content flips has_new=true');
  assert.equal(forA.seen, false);

  // Архивация новой непросмотренной story возвращает seen=true
  updateStoryV2(st2.id, { status: 'archived' }, null);
  forA = listHighlightsV2({ forPublic: true, viewerId: viewerA }).find((h) => h.id === hl.id)!;
  assert.equal(forA.has_new, false);
  assert.equal(forA.seen, true);
});

test('Expired offer hides stale promo CTA; unpublished/closed hotel disables hotel CTA; safe URL validation', () => {
  assert.equal(safeStoryActionUrl('javascript:alert(1)'), null);
  assert.equal(safeStoryActionUrl('http://insecure.example.com'), null);
  assert.equal(safeStoryActionUrl('https://127.0.0.1/test'), null);
  assert.equal(safeStoryActionUrl('https://aeroroute.md/offers/summer'), 'https://aeroroute.md/offers/summer');
  assert.equal(safeStoryActionUrl('/#hotels'), '/#hotels');

  const draftHotelId = insertHotel({ name: 'Hidden Hotel', status: 'draft' });
  const closedHotelId = insertHotel({ name: 'Closed Hotel', status: 'published', is_closed: 1 });
  const liveHotelId = insertHotel({ name: 'Open Resort', status: 'published', is_closed: 0 });

  const sDraftHotel = createStoryV2(
    {
      title: { ru: 'Отель черновик' },
      media_url: 'https://example.com/h1.jpg',
      status: 'published',
      show_in_active_feed: 1,
      hotel_id: draftHotelId,
      cta_type: 'hotel',
    },
    null
  );
  const sClosedHotel = createStoryV2(
    {
      title: { ru: 'Закрытый отель' },
      media_url: 'https://example.com/h2.jpg',
      status: 'published',
      show_in_active_feed: 1,
      hotel_id: closedHotelId,
      cta_type: 'booking',
    },
    null
  );
  const sExpiredOffer = createStoryV2(
    {
      title: { ru: 'Старая акция' },
      media_url: 'https://example.com/promo.jpg',
      status: 'published',
      show_in_active_feed: 1,
      hotel_id: liveHotelId,
      content_type: 'promotion',
      offer_price: 599,
      offer_currency: 'EUR',
      offer_valid_until: '2024-01-01',
      cta_type: 'promotion',
    },
    null
  );

  const pubDraft = getStoryV2ById(sDraftHotel.id, { forPublic: true })!;
  assert.equal(pubDraft.linked_hotel, null);
  assert.equal(pubDraft.cta_available, false);

  const pubClosed = getStoryV2ById(sClosedHotel.id, { forPublic: true })!;
  assert.equal(pubClosed.linked_hotel, null);
  assert.equal(pubClosed.cta_available, false);

  const pubOffer = getStoryV2ById(sExpiredOffer.id, { forPublic: true })!;
  assert.equal(pubOffer.offer_expired, true);
  assert.equal(pubOffer.offer_price, null, 'Expired offer price must not be shown publicly');
  assert.equal(pubOffer.cta_available, false, 'Expired promo CTA must be deactivated');
});

test('MP4 magic bytes, media in-use deletion block, RBAC settings, and analytics aggregation', async () => {
  // MP4 magic bytes (ftyp)
  const validMp4 = Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x70, 0x34, 0x32]);
  const fakeMp4 = Buffer.from('NOT_A_VIDEO_HEADER');
  assert.equal(detectStoryMediaMagicBytes(validMp4)?.mime, 'video/mp4');
  assert.equal(detectStoryMediaMagicBytes(fakeMp4), null);

  // Запрет удаления используемого медиафайла
  const media = registerStoryMedia(
    {
      storage_key: 'stories/test-used.jpg',
      media_url: '/uploads/stories/test-used.jpg',
      media_type: 'image',
      mime_type: 'image/jpeg',
      file_size: 1234,
    },
    null
  );
  const st = createStoryV2(
    {
      title: { ru: 'Media test' },
      media_id: media.id,
      media_url: media.media_url,
      status: 'published',
      show_in_active_feed: 1,
    },
    null
  );
  const blocked = await deleteStoryMedia(media.id);
  assert.equal(blocked.deleted, false);
  assert.equal(blocked.reason, 'in_use');

  // После отвязки от Story медиа можно удалить
  updateStoryV2(st.id, { media_id: null, media_url: 'https://example.com/other.jpg' }, null);
  const removed = await deleteStoryMedia(media.id);
  assert.equal(removed.deleted, true);

  // RBAC: superadmin vs editor
  assert.equal(checkStoryPermission('editor', 'settings').allowed, false);
  assert.equal(checkStoryPermission('superadmin', 'settings').allowed, true);
  updateStoriesModuleSettings({ editor_can_publish: false, editor_can_delete: false, editor_can_manage_collections: false });
  const cfg = getStoriesModuleSettings();
  assert.equal(checkStoryPermission('editor', 'publish', cfg).allowed, false);
  assert.equal(checkStoryPermission('editor', 'delete', cfg).allowed, false);
  assert.equal(checkStoryPermission('editor', 'collections', cfg).allowed, false);
  assert.equal(checkStoryPermission('superadmin', 'delete', cfg).allowed, true);

  // Analytics deduplication & funnel report
  recordStoryEvent({ eventType: 'highlights_impression', viewerId: 'viewer-an-1', sessionId: 'sess-1' });
  recordStoryView({ storyId: st.id, viewerId: 'viewer-an-1', sessionId: 'sess-1', completed: false, completionPercentage: 25 });
  recordStoryView({ storyId: st.id, viewerId: 'viewer-an-1', sessionId: 'sess-1', completed: true, completionPercentage: 95 });
  recordStoryEvent({ eventType: 'story_cta_click', viewerId: 'viewer-an-1', sessionId: 'sess-1', storyId: st.id });

  const report = getStoriesAnalyticsReport(7);
  assert.ok(report.totals.opens >= 1);
  assert.ok(report.totals.completions >= 1);
  assert.ok(report.totals.cta_clicks >= 1);
  assert.ok(report.top_stories.some((item) => item.id === st.id && item.views === 1), 'Deduplicates views within same sessionId');
});

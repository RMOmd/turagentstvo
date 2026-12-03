import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getAppDb, resetDbForTests } from '@/lib/db';
import {
  checkAdminAccessByToken,
  createAdminSession,
  ensureAdminSeeded,
  getAdminBySessionToken,
  hashPassword,
  resetAdminSeedCheckForTests,
  verifyPassword,
} from '@/lib/admin/session-core';
import {
  checkLoginRateLimit,
  clearEmailLoginAttempts,
  recordFailedLoginAttempt,
} from '@/lib/admin/login-rate-limit';
import { GOOGLE_MAPS_HOSTS, safeHttpsUrl, TRIPADVISOR_HOSTS } from '@/lib/safe-url';
import { checkRateLimit } from '@/lib/rate-limit';
import {
  consumeDailyAiRequestBudget,
  consumeDailyModelCallBudget,
} from '@/lib/ai/usage-budget';
import { validateBookingRequest } from '@/lib/bookings';
import { detectImageMagicBytes, resolveSafeUploadFilePath } from '@/lib/uploads';
import { getAvailableCities, getHotelById, searchHotels } from '@/lib/hotels-repo';
import { loadOrCreateSession } from '@/lib/ai/gemini-context';

let tempDir = '';
let prevDbPath: string | undefined;
let prevUploadsDir: string | undefined;

async function insertTestHotel(
  overrides: Partial<{ slug: string; name: string; status: string; is_closed: number; price: number }> = {}
): Promise<number> {
  const db = await getAppDb();
  const slug = overrides.slug ?? `test-hotel-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const res = await db.run(
    `INSERT INTO hotels (
      slug, name, country, country_code, region, city, stars, price_tier,
      base_price_night_rub, lat, lng, beach_surface, vibe_tags,
      food_score, beach_score, sea_distance_m, history_distance_km,
      kids_score, quiet_score, overall_score, agent_summary, needs_rescore,
      status, data_quality, is_closed, updated_at
    ) VALUES (?, ?, 'Турция', 'TR', 'Europe', 'TestCity', 5, 'luxury', ?, 36.8, 30.7, 'sand', '["beach"]', 9.0, 9.0, 100, 3.0, 8.5, 9.0, 9.1, ?, 0, ?, 'complete', ?, ?)`,
    [
      slug,
      overrides.name ?? 'Test Grand Hotel',
      overrides.price ?? 10000,
      JSON.stringify({ pitch: 'Test pitch', food_note: 'Good', beach_note: 'Sand', surroundings_note: 'Center', honest_cons: 'None' }),
      overrides.status ?? 'published',
      overrides.is_closed ?? 0,
      new Date().toISOString(),
    ]
  );
  return Number(res.lastInsertRowid);
}

test.before(async () => {
  prevDbPath = process.env.DB_PATH;
  prevUploadsDir = process.env.UPLOADS_DIR;
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aeroroute-sec-'));
  process.env.DB_PATH = path.join(tempDir, 'test.db');
  process.env.UPLOADS_DIR = path.join(tempDir, 'uploads');
  await resetDbForTests();
  resetAdminSeedCheckForTests();
  await getAppDb();
});

test.after(async () => {
  await resetDbForTests();
  resetAdminSeedCheckForTests();
  if (prevDbPath === undefined) delete process.env.DB_PATH;
  else process.env.DB_PATH = prevDbPath;
  if (prevUploadsDir === undefined) delete process.env.UPLOADS_DIR;
  else process.env.UPLOADS_DIR = prevUploadsDir;
  if (tempDir && fs.existsSync(tempDir)) {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('P2-3: Numbered SQLite schema migrations record versions idempotently', async () => {
  const db = await getAppDb();
  const rows = await db.query<{
    version: number;
    name: string;
  }>('SELECT version, name FROM schema_migrations ORDER BY version ASC');
  assert.ok(rows.some((r) => r.version === 1));
  assert.ok(rows.some((r) => r.version === 2));
});

test('P0-2: Without INITIAL_ADMIN_* env vars no default admin is created', async () => {
  const prevEmail = process.env.INITIAL_ADMIN_EMAIL;
  const prevPass = process.env.INITIAL_ADMIN_PASSWORD;
  delete process.env.INITIAL_ADMIN_EMAIL;
  delete process.env.INITIAL_ADMIN_PASSWORD;
  resetAdminSeedCheckForTests();

  try {
    await ensureAdminSeeded();
    const db = await getAppDb();
    const row = (await db.get<{ c: number }>('SELECT COUNT(*) as c FROM admin_users'))!;
    assert.equal(row.c, 0);

    // Too-short env password must also be rejected
    process.env.INITIAL_ADMIN_EMAIL = 'short@aeroroute.md';
    process.env.INITIAL_ADMIN_PASSWORD = 'short';
    resetAdminSeedCheckForTests();
    await ensureAdminSeeded();
    const rowAfterShort = (await db.get<{ c: number }>('SELECT COUNT(*) as c FROM admin_users'))!;
    assert.equal(rowAfterShort.c, 0);
  } finally {
    if (prevEmail === undefined) delete process.env.INITIAL_ADMIN_EMAIL;
    else process.env.INITIAL_ADMIN_EMAIL = prevEmail;
    if (prevPass === undefined) delete process.env.INITIAL_ADMIN_PASSWORD;
    else process.env.INITIAL_ADMIN_PASSWORD = prevPass;
    resetAdminSeedCheckForTests();
  }
});

test('P2-2 Auth: verifyPassword, expired sessions, inactive users, and editor vs superadmin RBAC', async () => {
  const hash = hashPassword('CorrectHorseBattery99');
  assert.equal(verifyPassword('CorrectHorseBattery99', hash), true);
  assert.equal(verifyPassword('WrongPassword', hash), false);
  assert.equal(verifyPassword('CorrectHorseBattery99', 'corrupted-without-colon'), false);
  assert.equal(verifyPassword('CorrectHorseBattery99', ''), false);

  const db = await getAppDb();
  const now = new Date().toISOString();
  const editorRes = await db.run(
    `INSERT INTO admin_users (email, name, password_hash, role, is_active, created_at)
     VALUES (?, ?, ?, 'editor', 1, ?)`,
    ['editor@aeroroute.md', 'Editor User', hash, now]
  );
  const editorId = Number(editorRes.lastInsertRowid);

  const { token: editorToken } = await createAdminSession(editorId);
  const validAdmin = await getAdminBySessionToken(editorToken);
  assert.equal(validAdmin?.email, 'editor@aeroroute.md');

  // Editor must receive 403 where superadmin is required
  const superCheck = await checkAdminAccessByToken(editorToken, { requireSuperadmin: true });
  assert.equal(superCheck.ok, false);
  if (!superCheck.ok) {
    assert.equal(superCheck.status, 403);
  }

  // Disabled admin cannot authenticate with existing session
  await db.run('UPDATE admin_users SET is_active = 0 WHERE id = ?', [editorId]);
  assert.equal(await getAdminBySessionToken(editorToken), null);
  const inactiveCheck = await checkAdminAccessByToken(editorToken);
  assert.equal(inactiveCheck.ok, false);
  if (!inactiveCheck.ok) {
    assert.equal(inactiveCheck.status, 401);
  }

  // Re-enable admin, expire session manually -> session rejected & deleted
  await db.run('UPDATE admin_users SET is_active = 1 WHERE id = ?', [editorId]);
  await db.run('UPDATE admin_sessions SET expires_at = ? WHERE id = ?', ['2020-01-01T00:00:00.000Z', editorToken]);
  assert.equal(await getAdminBySessionToken(editorToken), null);
});

test('P0-3: Brute-force limiter blocks 6th failed attempt for email and clears on success', async () => {
  const email = 'brute-test@aeroroute.md';
  const ip = '198.51.100.10';
  const baseMs = Date.now();

  for (let i = 0; i < 5; i++) {
    const status = await checkLoginRateLimit(ip, email, baseMs + i);
    assert.equal(status.blocked, false);
    await recordFailedLoginAttempt(ip, email, baseMs + i);
  }

  const sixth = await checkLoginRateLimit(ip, email, baseMs + 100);
  assert.equal(sixth.blocked, true);
  assert.ok(sixth.retryAfterSec >= 1);

  await clearEmailLoginAttempts(email);
  const afterClear = await checkLoginRateLimit(ip, email, baseMs + 200);
  assert.equal(afterClear.blocked, false);
});

test('P0-4: safeHttpsUrl strictly allows whitelisted HTTPS hosts only', () => {
  assert.equal(
    safeHttpsUrl('https://www.google.com/maps/place/Test', GOOGLE_MAPS_HOSTS),
    'https://www.google.com/maps/place/Test'
  );
  assert.equal(
    safeHttpsUrl('https://maps.app.goo.gl/abc123', GOOGLE_MAPS_HOSTS),
    'https://maps.app.goo.gl/abc123'
  );
  assert.equal(
    safeHttpsUrl('https://www.tripadvisor.com/Hotel_Review-g1-d2.html', TRIPADVISOR_HOSTS),
    'https://www.tripadvisor.com/Hotel_Review-g1-d2.html'
  );

  // Reject attacker hosts, http:, javascript:, credentials, malformed input
  assert.equal(safeHttpsUrl('https://google.attacker.com/maps', GOOGLE_MAPS_HOSTS), null);
  assert.equal(safeHttpsUrl('http://www.google.com/maps', GOOGLE_MAPS_HOSTS), null);
  assert.equal(safeHttpsUrl('javascript:alert(1)', GOOGLE_MAPS_HOSTS), null);
  assert.equal(safeHttpsUrl('https://user:pass@www.google.com/maps', GOOGLE_MAPS_HOSTS), null);
  assert.equal(safeHttpsUrl('not a url', TRIPADVISOR_HOSTS), null);
});

test('P1-1: SQLite rate limiter and daily AI budget enforce limits consistently', async () => {
  const key = 'test:chat:192.0.2.55';
  const t0 = Date.now();
  assert.equal((await checkRateLimit(key, 2, 60_000, { now: t0 })).allowed, true);
  assert.equal((await checkRateLimit(key, 2, 60_000, { now: t0 + 10 })).allowed, true);
  const blocked = await checkRateLimit(key, 2, 60_000, { now: t0 + 20 });
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSec >= 1);

  const prevReq = process.env.AI_DAILY_REQUEST_LIMIT;
  const prevModel = process.env.AI_DAILY_MODEL_CALL_LIMIT;
  process.env.AI_DAILY_REQUEST_LIMIT = '2';
  process.env.AI_DAILY_MODEL_CALL_LIMIT = '2';
  try {
    assert.equal((await consumeDailyAiRequestBudget()).allowed, true);
    assert.equal((await consumeDailyAiRequestBudget()).allowed, true);
    assert.equal((await consumeDailyAiRequestBudget()).allowed, false);

    assert.equal((await consumeDailyModelCallBudget()).allowed, true);
    assert.equal((await consumeDailyModelCallBudget()).allowed, true);
    assert.equal((await consumeDailyModelCallBudget()).allowed, false);
  } finally {
    if (prevReq === undefined) delete process.env.AI_DAILY_REQUEST_LIMIT;
    else process.env.AI_DAILY_REQUEST_LIMIT = prevReq;
    if (prevModel === undefined) delete process.env.AI_DAILY_MODEL_CALL_LIMIT;
    else process.env.AI_DAILY_MODEL_CALL_LIMIT = prevModel;
  }
});

test('P1-3: Magic-byte verification and upload path traversal guard', () => {
  const pngBuf = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
  assert.deepEqual(detectImageMagicBytes(pngBuf), { ext: '.png', mime: 'image/png' });

  const jpgBuf = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(detectImageMagicBytes(jpgBuf), { ext: '.jpg', mime: 'image/jpeg' });

  const fakePng = Buffer.from('<script>alert("xss")</script>', 'utf8');
  assert.equal(detectImageMagicBytes(fakePng), null);

  assert.equal(resolveSafeUploadFilePath(['..', 'data', 'aeroroute.db']), null);
  assert.equal(resolveSafeUploadFilePath(['stories', 'evil.html']), null);
  const validUpload = resolveSafeUploadFilePath(['stories', 'banner.webp']);
  assert.ok(validUpload);
  assert.equal(validUpload.contentType, 'image/webp');
});

test('P1-4 & P1-2: Draft hotels stay hidden everywhere and bookings validate + price on server', async () => {
  const publishedId = await insertTestHotel({ name: 'Published Resort', status: 'published', price: 10000 });
  const db = await getAppDb();
  await db.run(
    `INSERT INTO hotels (
      slug, name, country, country_code, region, city, stars, price_tier,
      base_price_night_rub, lat, lng, beach_surface, vibe_tags,
      food_score, beach_score, sea_distance_m, history_distance_km,
      kids_score, quiet_score, overall_score, agent_summary, needs_rescore,
      status, data_quality, is_closed, updated_at
    ) VALUES (?, ?, 'Турция', 'TR', 'Europe', 'DraftOnlyCity', 4, 'mid', 5000, 36.8, 30.7, 'none', '[]', 0, 0, 0, 0, 0, 0, 0, '{}', 1, 'draft', 'needs_verification', 0, ?)`,
    [`draft-city-${Date.now()}`, 'Draft OSM Hotel', new Date().toISOString()]
  );
  const draftRow = (await db.get<{ id: number }>("SELECT id FROM hotels WHERE city = 'DraftOnlyCity'"))!;
  const draftId = draftRow.id;

  assert.ok(await getHotelById(publishedId));
  assert.equal(await getHotelById(draftId), null);

  const cities = await getAvailableCities(['Турция']);
  assert.ok(!cities.some((c) => c.city === 'DraftOnlyCity'));

  const publicList = await searchHotels({ include_drafts: false });
  assert.ok(publicList.some((h) => h.id === publishedId));
  assert.ok(!publicList.some((h) => h.id === draftId));

  // Ensure draft is rejected in booking validation
  const draftBooking = await validateBookingRequest(
    {
      hotel_id: draftId,
      client_name: 'Иван Петров',
      client_contact: '+37369000111',
      date_from: '2099-06-01',
      date_to: '2099-06-08',
      guests: 2,
      nights: 7,
      consent_accepted: true,
    },
    '2099-01-01'
  );
  assert.equal(draftBooking.ok, false);

  // Spoofed hotel_name & price from client must be replaced by server values
  const validBooking = await validateBookingRequest(
    {
      hotel_id: publishedId,
      hotel_name: 'FAKE HOTEL',
      total_display: '€1',
      currency: 'EUR',
      client_name: '<b>Иван Петров</b>',
      client_contact: '+373 69 000 111',
      date_from: '2099-06-01',
      date_to: '2099-06-08',
      guests: 2,
      children: 1,
      nights: 7,
      consent_accepted: true,
    },
    '2099-01-01'
  );
  assert.equal(validBooking.ok, true);
  if (validBooking.ok && !validBooking.honeypot) {
    assert.equal(validBooking.data.hotelName, 'Published Resort');
    assert.equal(validBooking.data.clientName, 'Иван Петров');
    assert.notEqual(validBooking.data.totalDisplay, '€1');
    assert.ok(validBooking.data.totalDisplay.includes('€'));
  }

  // Missing consent rejected
  const noConsent = await validateBookingRequest(
    {
      hotel_id: publishedId,
      client_name: 'Иван Петров',
      client_contact: 'ivan@example.com',
      date_from: '2099-06-01',
      date_to: '2099-06-08',
      guests: 2,
      nights: 7,
      consent_accepted: false,
    },
    '2099-01-01'
  );
  assert.equal(noConsent.ok, false);

  // Honeypot silent acceptance
  const botTrap = await validateBookingRequest({ website: 'http://spam.example', hotel_id: publishedId });
  assert.equal(botTrap.ok, true);
  if (botTrap.ok) {
    assert.equal(botTrap.honeypot, true);
  }
});

test('P2-4: Chat context rejects unknown client session IDs and assigns server UUID', async () => {
  const s = await loadOrCreateSession({
    message: 'Привет',
    session_id: 'predictable-client-id-123',
    channel: 'text',
  });
  assert.notEqual(s.session_id, 'predictable-client-id-123');
  assert.match(s.session_id, /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
});

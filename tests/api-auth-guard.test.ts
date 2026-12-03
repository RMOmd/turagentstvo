import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Сознательно публичные маршруты. Изменение этого списка требует осознанного решения.
const PUBLIC_ROUTES = new Set([
  'api/hotels/route.ts',
  'api/hotels/[id]/route.ts',
  'api/hotels/[id]/translate/route.ts',
  'api/hotels/translate-batch/route.ts',
  'api/countries/route.ts',
  'api/events/route.ts',
  'api/stories/route.ts',
  'api/stories/feed/route.ts',
  'api/stories/[id]/route.ts',
  'api/stories/[id]/view/route.ts',
  'api/stories/[id]/events/route.ts',
  'api/highlights/route.ts',
  'api/highlights/[id]/route.ts',
  'api/highlights/[id]/stories/route.ts',
  'api/highlights/[id]/view/route.ts',
  'api/collections/route.ts',
  'api/collections/[id]/route.ts',
  'api/collections/[id]/stories/route.ts',
  'api/chat/route.ts',
  'api/bookings/route.ts',
  'api/fx/route.ts',
  'api/admin/auth/login/route.ts',
  'api/admin/auth/logout/route.ts',
  'uploads/[...path]/route.ts',
]);

const SUPERADMIN_REQUIRED_ROUTES = new Set([
  'api/admin/sync/route.ts',
  'api/admin/discover/route.ts',
  'api/admin/import-hotels/route.ts',
  'api/admin/import-joinup/route.ts',
  'api/admin/events/import/route.ts',
  'api/admin/users/route.ts',
  'api/admin/users/[id]/route.ts',
  'api/admin/stories/settings/route.ts',
]);

function findRoutes(dir: string, base: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return findRoutes(full, base);
    return entry.name === 'route.ts' ? [path.relative(base, full).replaceAll('\\', '/')] : [];
  });
}

test('All non-public route handlers enforce requireAdminApi() on every HTTP method', () => {
  const appDir = path.join(process.cwd(), 'src', 'app');
  const allRoutes = findRoutes(appDir, appDir);

  assert.ok(allRoutes.length > 0, 'Expected route handlers in src/app');

  const protectedRoutes = allRoutes.filter((r) => !PUBLIC_ROUTES.has(r));
  const missingAuth: string[] = [];
  const underGuardedMethods: string[] = [];

  for (const rel of protectedRoutes) {
    const content = fs.readFileSync(path.join(appDir, rel), 'utf8');
    const authCalls = (content.match(/requireAdminApi\(/g) ?? []).length;
    const exportedHandlers = (
      content.match(/export\s+async\s+function\s+(GET|POST|PUT|PATCH|DELETE)\b/g) ?? []
    ).length;

    if (authCalls === 0) {
      missingAuth.push(rel);
    } else if (authCalls < exportedHandlers) {
      underGuardedMethods.push(`${rel} (handlers=${exportedHandlers}, requireAdminApi=${authCalls})`);
    }
  }

  assert.deepEqual(
    missingAuth,
    [],
    `Unprotected non-public routes without requireAdminApi():\n${missingAuth.join('\n')}`
  );
  assert.deepEqual(
    underGuardedMethods,
    [],
    `Routes with fewer requireAdminApi() calls than HTTP handlers:\n${underGuardedMethods.join('\n')}`
  );
});

test('Mass import/sync and user management routes require superadmin role', () => {
  const appDir = path.join(process.cwd(), 'src', 'app');
  for (const rel of SUPERADMIN_REQUIRED_ROUTES) {
    const content = fs.readFileSync(path.join(appDir, rel), 'utf8');
    assert.ok(
      content.includes('requireSuperadmin: true'),
      `Expected requireSuperadmin: true in ${rel}`
    );
  }
});

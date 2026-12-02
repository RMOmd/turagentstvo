import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

function loadEnv() {
  const env = { ...process.env };
  const envPath = path.join(process.cwd(), '.env.local');
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const t = line.trim();
      if (!t || t.startsWith('#') || !t.includes('=')) continue;
      const idx = t.indexOf('=');
      const k = t.slice(0, idx).trim();
      const v = t.slice(idx + 1).trim();
      if (!env[k]) env[k] = v;
    }
  }
  return env;
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function parseArgs(env) {
  const args = process.argv.slice(2);
  const opts = {
    email: env.INITIAL_ADMIN_EMAIL || 'admin@aeroroute.md',
    password: env.INITIAL_ADMIN_PASSWORD || 'AeroRoute2026!',
    name: env.INITIAL_ADMIN_NAME || 'Главный администратор',
    role: 'superadmin',
  };
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--email' && args[i + 1]) opts.email = args[++i].trim().toLowerCase();
    else if (args[i] === '--password' && args[i + 1]) opts.password = args[++i];
    else if (args[i] === '--name' && args[i + 1]) opts.name = args[++i];
    else if (args[i] === '--role' && args[i + 1]) opts.role = args[++i] === 'editor' ? 'editor' : 'superadmin';
  }
  return opts;
}

const env = loadEnv();
const opts = parseArgs(env);
const dbPath = path.join(process.cwd(), 'data', 'aeroroute.db');
const db = new DatabaseSync(dbPath);
db.exec('PRAGMA journal_mode = WAL;');
db.exec(`
  CREATE TABLE IF NOT EXISTS admin_users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'editor',
    is_active INTEGER NOT NULL DEFAULT 1,
    last_login_at TEXT,
    created_at TEXT NOT NULL
  );
`);

const now = new Date().toISOString();
const hash = hashPassword(opts.password);
db.prepare(`
  INSERT INTO admin_users (email, name, password_hash, role, is_active, created_at)
  VALUES (?, ?, ?, ?, 1, ?)
  ON CONFLICT(email) DO UPDATE SET
    name = excluded.name,
    password_hash = excluded.password_hash,
    role = excluded.role,
    is_active = 1
`).run(opts.email.toLowerCase(), opts.name, hash, opts.role, now);

const row = db.prepare('SELECT id, email, name, role, is_active FROM admin_users WHERE email = ?').get(opts.email.toLowerCase());
console.log('[create-admin] Ready:', row);

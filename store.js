import { DatabaseSync } from 'node:sqlite';
import { randomBytes, randomInt } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export const WEEK = 7 * 24 * 60 * 60 * 1000;

// No 0/O/1/l/I, so a code can be read aloud or typed by hand.
const ALPHABET = '23456789abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ';
const newCode = () =>
  Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');

export function openStore(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS links (
      code       TEXT PRIMARY KEY,
      token      TEXT NOT NULL UNIQUE,  -- secret: whoever has it can see the count
      url        TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    -- One row per device per link.
    CREATE TABLE IF NOT EXISTS devices (
      code         TEXT NOT NULL REFERENCES links(code),
      device       TEXT NOT NULL,
      last_counted INTEGER NOT NULL,
      times        INTEGER NOT NULL DEFAULT 1,
      PRIMARY KEY (code, device)
    ) WITHOUT ROWID;
  `);

  const insertLink = db.prepare(
    'INSERT OR IGNORE INTO links (code, token, url, created_at) VALUES (?, ?, ?, ?)');
  const selectLink = db.prepare('SELECT url FROM links WHERE code = ?');
  const countVisit = db.prepare(`
    INSERT INTO devices (code, device, last_counted) VALUES (?, ?, ?)
    ON CONFLICT (code, device) DO UPDATE
      SET last_counted = excluded.last_counted, times = times + 1
      WHERE excluded.last_counted - last_counted >= ${WEEK}`);
  const selectStats = db.prepare(`
    SELECT l.code, l.url, l.created_at AS createdAt,
           COALESCE(SUM(d.times), 0) AS count,
           COUNT(d.device) AS devices
    FROM links l LEFT JOIN devices d ON d.code = l.code
    WHERE l.token = ? GROUP BY l.code`);

  return {
    create(url, now = Date.now()) {
      const token = randomBytes(16).toString('hex');
      for (;;) {
        const code = newCode();
        if (insertLink.run(code, token, url, now).changes) return { code, token, url };
      }
    },
    find: (code) => selectLink.get(code)?.url,
    /** Returns true if this visit was counted. */
    visit: (code, device, now = Date.now()) =>
      Number(countVisit.run(code, device, now).changes) === 1,
    stats: (token) => selectStats.get(token),
    close: () => db.close(),
  };
}

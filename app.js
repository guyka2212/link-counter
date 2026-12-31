import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';

const asset = (name, type) => ({
  body: readFileSync(new URL(`./public/${name}`, import.meta.url)), type,
});
const ASSETS = {
  '/': asset('index.html', 'text/html; charset=utf-8'),
  '/style.css': asset('style.css', 'text/css; charset=utf-8'),
  '/main.js': asset('main.js', 'text/javascript; charset=utf-8'),
  '/icon.svg': asset('icon.svg', 'image/svg+xml'),
};
const NOT_FOUND = asset('404.html', 'text/html; charset=utf-8');

const COOKIE = 'device';
const COOKIE_AGE = 400 * 24 * 60 * 60; // seconds; the longest browsers allow
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

// Chat apps fetch a link to draw its preview; that is not a person opening it.
// (Cubot is a phone brand, hence the lookbehind.)
const BOT = /(?<!cu)bot|crawl|spider|preview|facebookexternalhit|^whatsapp|^curl|^wget|python-/i;

/** Turns "example.com" or a full address into a safe URL, or returns null. */
export function normalizeUrl(input, ownHost) {
  if (typeof input !== 'string') return null;
  let text = input.trim();
  if (!text || text.length > 2048) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) text = `https://${text}`;
  let url;
  try { url = new URL(text); } catch { return null; }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (url.username || url.password) return null;
  if (!/[^.]\.[^.]/.test(url.hostname)) return null;
  if (url.host === ownHost) return null; // would redirect in a loop
  return url.href;
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 64 * 1024) throw new Error('body too large');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export function createApp(store, { now = Date.now } = {}) {
  const send = (res, status, { body, type }, headers = {}) =>
    res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-cache', ...headers }).end(body);
  const json = (res, status, data) =>
    send(res, status, { body: JSON.stringify(data), type: 'application/json' }, { 'Cache-Control': 'no-store' });

  async function api(req, res, path) {
    if (req.method !== 'POST') return json(res, 405, { error: 'Use POST.' });
    let body;
    try { body = await readJson(req); } catch { return json(res, 400, { error: 'Bad request.' }); }

    if (path === '/api/links') {
      const url = normalizeUrl(body?.url, req.headers.host);
      if (!url) return json(res, 400, { error: 'That isn’t a web address we can shorten. Try something like example.com.' });
      return json(res, 201, store.create(url, now()));
    }
    if (path === '/api/stats') {
      const tokens = Array.isArray(body?.tokens) ? body.tokens.slice(0, 500) : [];
      const links = tokens.flatMap((token) => {
        const stats = typeof token === 'string' && store.stats(token);
        return stats ? [{ token, ...stats }] : [];
      });
      return json(res, 200, { links });
    }
    return json(res, 404, { error: 'Not found.' });
  }

  function open(req, res, code) {
    const url = store.find(code);
    if (!url) return send(res, 404, NOT_FOUND);

    // Refuse speculative loads: the browser asks again if the person really opens it.
    if (/prefetch|prerender/i.test(req.headers['sec-purpose'] ?? req.headers.purpose ?? '')) {
      return res.writeHead(503, { 'Cache-Control': 'no-store' }).end();
    }

    const headers = { Location: url, 'Cache-Control': 'no-store' };
    const agent = req.headers['user-agent'] ?? '';
    if (req.method === 'GET' && agent && !BOT.test(agent)) {
      const known = req.headers.cookie?.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]*)`))?.[1];
      const device = UUID.test(known ?? '') ? known : randomUUID();
      store.visit(code, device, now());
      const secure = req.headers['x-forwarded-proto']?.startsWith('https') ? '; Secure' : '';
      headers['Set-Cookie'] =
        `${COOKIE}=${device}; Path=/; Max-Age=${COOKIE_AGE}; HttpOnly; SameSite=Lax${secure}`;
    }
    res.writeHead(302, headers).end();
  }

  return createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'; base-uri 'none'");
    try {
      const path = req.url.split('?')[0];
      if (path.startsWith('/api/')) return await api(req, res, path);
      if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405).end();
      if (Object.hasOwn(ASSETS, path)) return send(res, 200, ASSETS[path]);
      return open(req, res, path.slice(1).replace(/\/$/, ''));
    } catch (error) {
      console.error(error);
      if (!res.headersSent) res.writeHead(500);
      res.end();
    }
  });
}

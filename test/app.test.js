import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp, normalizeUrl } from '../app.js';
import { openStore, WEEK } from '../store.js';

const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1';
let clock = 1_800_000_000_000;
let server, base;

before(async () => {
  server = createApp(openStore(':memory:'), { now: () => clock });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const post = (path, body) => fetch(base + path, { method: 'POST', body: JSON.stringify(body) });
const create = async (url = 'example.com') => (await post('/api/links', { url })).json();
const stats = async ({ token }) => (await (await post('/api/stats', { tokens: [token] })).json()).links[0];

/** A browser: keeps its cookie between visits. */
function device(agent = PHONE) {
  let cookie;
  return async (link, { method = 'GET', headers = {} } = {}) => {
    const res = await fetch(`${base}/${link.code}`, {
      method, redirect: 'manual',
      headers: { 'user-agent': agent, ...(cookie && { cookie }), ...headers },
    });
    cookie = res.headers.get('set-cookie')?.split(';')[0] ?? cookie;
    return res;
  };
}

test('a short link redirects to the address', async () => {
  const res = await device()(await create('example.com/a?b=1'));
  assert.equal(res.status, 302);
  assert.equal(res.headers.get('location'), 'https://example.com/a?b=1');
  assert.equal(res.headers.get('cache-control'), 'no-store');
});

test('20 opens from one device count once; another device adds one', async () => {
  const link = await create();
  const open = device();
  for (let i = 0; i < 20; i++) await open(link);
  assert.equal((await stats(link)).count, 1);
  await device()(link);
  assert.equal((await stats(link)).count, 2);
});

test('the same device counts again only after a full week', async () => {
  const link = await create();
  const open = device();
  await open(link);
  clock += WEEK - 1;
  await open(link);
  assert.equal((await stats(link)).count, 1);
  clock += 1;
  await open(link);
  await open(link);
  const { count, devices } = await stats(link);
  assert.deepEqual({ count, devices }, { count: 2, devices: 1 });
});

test('one device counts separately on each link', async () => {
  const [a, b] = [await create(), await create()];
  const open = device();
  await open(a);
  await open(b);
  assert.equal((await stats(a)).count, 1);
  assert.equal((await stats(b)).count, 1);
});

test('previews, HEAD requests and prefetches do not count', async () => {
  const link = await create();
  for (const agent of ['WhatsApp/2.23.20.0', 'TelegramBot (like TwitterBot)', 'facebookexternalhit/1.1']) {
    assert.equal((await device(agent)(link)).status, 302);
  }
  await device()(link, { method: 'HEAD' });
  await device()(link, { headers: { 'sec-purpose': 'prefetch' } });
  assert.equal((await stats(link)).count, 0);
  await device('Mozilla/5.0 (Linux; Android 13; CUBOT P80) Chrome/120')(link);
  assert.equal((await stats(link)).count, 1);
});

test('unknown links give 404 and a public code does not reveal stats', async () => {
  assert.equal((await device()({ code: 'nope' })).status, 404);
  const link = await create();
  assert.equal(await stats({ token: link.code }), undefined);
});

test('addresses are cleaned up or refused', async () => {
  assert.equal(normalizeUrl(' example.com '), 'https://example.com/');
  assert.equal(normalizeUrl('http://example.com:8080/x'), 'http://example.com:8080/x');
  assert.equal(normalizeUrl('דוגמה.קום'), 'https://xn--6dbbec0c.xn--9dbq2a/');
  for (const bad of ['', 'hello', 'javascript:alert(1)', 'javascript://a.b/%0aalert(1)', 'ftp://a.com',
    'mailto:a@b.com', 'https://user:pw@a.com', 'a b.com', 'short.test/abc', null, 5]) {
    assert.equal(normalizeUrl(bad, 'short.test'), null, String(bad));
  }
  assert.equal((await post('/api/links', { url: 'nope' })).status, 400);
  assert.equal((await fetch(`${base}/api/links`, { method: 'POST', body: '{' })).status, 400);
});

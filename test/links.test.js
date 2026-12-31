import { test } from 'node:test';
import assert from 'node:assert/strict';
import { codeFrom, isBot, normalizeUrl } from '../docs/links.js';

const HOME = 'https://me.github.io/link-counter/';

test('reads the code, also when an app adds to the address', () => {
  for (const s of ['?Ab3dE9', '?Ab3dE9=', '?Ab3dE9&fbclid=x']) assert.equal(codeFrom(s), 'Ab3dE9');
  for (const s of ['', '?', '?abc', '?Ab3dE9x', '?utm_source=x']) assert.equal(codeFrom(s), null);
});

test('addresses are cleaned up or refused', () => {
  assert.equal(normalizeUrl(' example.com ', HOME), 'https://example.com/');
  assert.equal(normalizeUrl('http://example.com:8080/x', HOME), 'http://example.com:8080/x');
  assert.equal(normalizeUrl(HOME, HOME), HOME);
  for (const bad of ['', 'hello', 'javascript:alert(1)', 'javascript://a.b/%0aalert(1)', 'ftp://a.com',
    'mailto:a@b.com', 'https://user:pw@a.com', 'a b.com', `${HOME}?Ab3dE9`]) {
    assert.equal(normalizeUrl(bad, HOME), null, bad);
  }
});

test('preview bots are recognised, phones are not', () => {
  for (const a of ['WhatsApp/2.23', 'TelegramBot', 'Googlebot/2.1', 'facebookexternalhit/1.1']) assert.ok(isBot(a), a);
  for (const a of ['Mozilla/5.0 (iPhone) Safari/604.1', 'Mozilla/5.0 (CUBOT P80) Chrome/120']) assert.ok(!isBot(a), a);
});

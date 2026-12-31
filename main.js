import { rpc } from './api.js';
import { normalizeUrl } from './links.js';

const $ = (selector, root = document) => root.querySelector(selector);
const form = $('#form');
const input = $('#url');
const message = $('#message');
const list = $('#list');
const KEY = 'link-counter';
const HOME = location.origin + location.pathname;

// Private tokens of this person's links, newest first.
let tokens = [];
try { tokens = JSON.parse(localStorage.getItem(KEY)) ?? []; } catch { /* start empty */ }

function remember(token) {
  tokens = [token, ...tokens.filter((t) => t !== token)];
  try { localStorage.setItem(KEY, JSON.stringify(tokens)); } catch { /* private mode */ }
}

function say(text, isError = false) {
  message.textContent = text;
  message.classList.toggle('error', isError);
  input.toggleAttribute('aria-invalid', isError);
}

async function copy(button, text) {
  const label = button.dataset.label ??= button.textContent;
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = 'Copied';
    setTimeout(() => { button.textContent = label; }, 1500);
  } catch {
    prompt('Copy this link:', text); // clipboard is blocked on plain http
  }
}

const cards = new Map(); // token -> <li>, kept so refreshing never steals focus

function card(link) {
  const li = $('#item').content.cloneNode(true).firstElementChild;
  const url = `${HOME}?${link.code}`;
  $('.short', li).href = url;
  $('.short', li).textContent = url.replace(/^https?:\/\//, '');
  $('.target', li).textContent = link.url;
  $('.target', li).title = link.url;
  $('.copy', li).addEventListener('click', (e) => copy(e.currentTarget, url));
  $('.private', li).addEventListener('click', (e) => copy(e.currentTarget, `${HOME}#${link.token}`));
  return li;
}

function update(li, link) {
  const text = String(link.count).padStart(4, '0');
  const before = li.dataset.count;
  if (before !== text) {
    const zeros = text.length - String(link.count).length;
    $('.digits', li).replaceChildren(...[...text].map((digit, i) => {
      const wheel = document.createElement('span');
      wheel.textContent = digit;
      wheel.classList.toggle('zero', i < zeros);
      wheel.classList.toggle('turned', before !== undefined && before[i] !== digit);
      return wheel;
    }));
    li.dataset.count = text;
  }
  const unit = $('.unit', li);
  unit.textContent = link.count === 1 ? 'count' : 'counts';
  unit.setAttribute('aria-label', `${link.count} ${unit.textContent}`);
  unit.setAttribute('role', 'img');
  const made = new Date(link.created_at).toLocaleDateString(undefined, { dateStyle: 'medium' });
  $('.detail', li).textContent =
    `${link.this_week} in the last 7 days, made ${made}`;
}

async function refresh() {
  if (!tokens.length) return;
  const found = await rpc('link_stats', { p_tokens: tokens });
  const links = tokens.flatMap((token) => found.find((link) => link.token === token) ?? []);
  links.forEach((link, i) => {
    if (!cards.has(link.token)) cards.set(link.token, card(link));
    const li = cards.get(link.token);
    update(li, link);
    if (list.children[i] !== li) list.insertBefore(li, list.children[i] ?? null);
  });
  $('#mine').hidden = !links.length;
}
const quietRefresh = () => refresh().catch(() => {}); // the next tick tries again

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!input.value.trim()) {
    say('Enter a web address first.', true);
    return input.focus();
  }
  const url = normalizeUrl(input.value, HOME);
  if (!url) {
    say('That isn’t a web address we can shorten. Try something like example.com.', true);
    return input.focus();
  }
  const button = $('button', form);
  button.disabled = true;
  try {
    const { token } = await rpc('create_link', { p_url: url });
    remember(token);
    input.value = '';
    say('Your short link is ready. Copy it below.');
    await quietRefresh();
  } catch {
    say('Couldn’t make the link. Check your connection and try again.', true);
  } finally {
    button.disabled = false;
  }
});

// Opening a stats link (#token) adds that link to this browser's list.
function readHash() {
  const token = location.hash.slice(1);
  if (!/^[0-9a-f]{32}$/.test(token)) return;
  remember(token);
  history.replaceState(null, '', HOME);
  quietRefresh();
}
addEventListener('hashchange', readHash);
readHash();

quietRefresh();
setInterval(() => { if (!document.hidden) quietRefresh(); }, 10_000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) quietRefresh(); });

$('button', form).disabled = false;

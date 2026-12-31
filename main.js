import { rpc } from './api.js';
import { normalizeUrl } from './links.js';

const $ = (selector, root = document) => root.querySelector(selector);
const form = $('#form');
const input = $('#url');
const message = $('#message');
const list = $('#list');
const KEY = 'link-counter';
const HOME = location.origin + location.pathname;

const SESSION = 'link-counter-session';

const load = (key) => {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
};
const save = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode */ }
};

// Private tokens of links kept in this browser, newest first.
// While signed in, refresh() moves them into the account.
let tokens = load(KEY) ?? [];
let session = load(SESSION); // { session, username } or null

function remember(token) {
  tokens = [token, ...tokens.filter((t) => t !== token)];
  save(KEY, tokens);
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

async function fetchLinks() {
  if (session) {
    const p_session = session.session;
    if (tokens.length) {
      const sent = tokens;
      await rpc('save_links', { p_session, p_tokens: sent });
      tokens = tokens.filter((token) => !sent.includes(token));
      save(KEY, tokens);
    }
    return rpc('my_links', { p_session });
  }
  if (!tokens.length) return [];
  const found = await rpc('link_stats', { p_tokens: tokens });
  return tokens.flatMap((token) => found.find((link) => link.token === token) ?? []);
}

async function refresh() {
  const asked = session;
  let links;
  try {
    links = await fetchLinks();
  } catch (error) {
    if (error.status === 401 && session && session === asked) {
      setSession(null);
      say('You were signed out. Sign in again to see your links.', true);
    }
    throw error;
  }
  if (session !== asked) return; // signed in or out meanwhile
  links.forEach((link, i) => {
    if (!cards.has(link.token)) cards.set(link.token, card(link));
    const li = cards.get(link.token);
    update(li, link);
    if (list.children[i] !== li) list.insertBefore(li, list.children[i] ?? null);
  });
  while (list.children.length > links.length) list.lastChild.remove();
  $('#empty').hidden = links.length > 0;
  $('#mine').hidden = !links.length && !session;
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
    say('That isn’t a web address. Try something like example.com.', true);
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

function setSession(value) {
  session = value;
  save(SESSION, value);
  list.replaceChildren();
  $('#mine').hidden = true;
  showAccount();
}

function showAccount() {
  $('#who').textContent = session?.username ?? '';
  for (const id of ['#who', '#sign-out']) $(id).hidden = !session;
  for (const id of ['#sign-in', '#sign-up']) $(id).hidden = Boolean(session);
  $('#note').textContent = `${session
    ? 'These links are saved in your account. Sign in on any device to see them.'
    : 'These links are saved only in this browser. Create an account to see them on any device.'
  } Don’t send a stats link to visitors: anyone who has it can see the count.`;
}

const dialog = $('#account');
const accountForm = $('#account-form');
const accountMessage = $('#account-message');
const ERRORS = {
  username: 'Use 3 to 30 letters or numbers for the username. Dots, dashes and underscores are fine too.',
  password: 'Use at least 8 characters for the password. Very long ones don’t work.',
  taken: 'That username is taken. Try another one.',
  wrong: 'Wrong username or password.',
  wait: 'Too many tries. Wait 15 minutes and try again.',
};
let creating = false;

function openAccount(create) {
  creating = create;
  $('#account-title').textContent = create ? 'Create account' : 'Sign in';
  $('#account-hint').textContent = create
    ? 'Keep your password somewhere safe. We don’t ask for an email, so we can’t send you a new one.' : '';
  $('#account-submit').textContent = create ? 'Create account' : 'Sign in';
  $('#account-switch').textContent = create ? 'I already have an account' : 'Create an account instead';
  $('#password').autocomplete = create ? 'new-password' : 'current-password';
  accountMessage.textContent = '';
  if (!dialog.open) dialog.showModal();
  $('#username').focus();
}

$('#sign-in').addEventListener('click', () => openAccount(false));
$('#sign-up').addEventListener('click', () => openAccount(true));
$('#account-switch').addEventListener('click', () => openAccount(!creating));
$('#account-close').addEventListener('click', () => dialog.close());
dialog.addEventListener('close', () => accountForm.reset());

accountForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = $('#account-submit');
  if (button.disabled) return;
  button.disabled = true;
  accountMessage.textContent = '';
  try {
    const result = await rpc(creating ? 'sign_up' : 'log_in', {
      p_username: $('#username').value.trim(), p_password: $('#password').value,
    });
    if (result.error) {
      accountMessage.textContent = ERRORS[result.error];
      $(result.error === 'password' ? '#password' : '#username').focus();
      return;
    }
    setSession(result);
    say('');
    dialog.close();
    await quietRefresh();
  } catch {
    accountMessage.textContent = 'Couldn’t reach the server. Check your connection and try again.';
  } finally {
    button.disabled = false;
  }
});

$('#sign-out').addEventListener('click', () => {
  rpc('log_out', { p_session: session.session }).catch(() => {});
  setSession(null);
  say('You’re signed out.');
  quietRefresh();
});

// Signed in or out in another tab.
addEventListener('storage', (event) => { if (event.key === SESSION) location.reload(); });

showAccount();

// Opening a stats link (#token) adds that link to this person's list.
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

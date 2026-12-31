import { rpc } from './api.js';
import { codeFrom, isBot } from './links.js';

const code = codeFrom(location.search);

function deviceId() {
  if (isBot(navigator.userAgent)) return null;
  let id;
  try { id = localStorage.getItem('device'); } catch { /* storage is blocked */ }
  if (!/^[0-9a-f-]{36}$/.test(id ?? '')) {
    id = crypto.randomUUID();
    try { localStorage.setItem('device', id); } catch { /* storage is blocked */ }
  }
  return id;
}

function show(title, text, retry) {
  document.querySelector('#opening h1').textContent = title;
  document.querySelector('#opening p').textContent = text;
  document.querySelector('#retry').hidden = !retry;
}

async function open() {
  show('Opening link…', '', false);
  try {
    const url = await rpc('open_link', { p_code: code, p_device: deviceId() });
    if (url && /^https?:\/\//i.test(url)) return location.replace(url);
    document.title = 'Link not found';
    show('This link doesn’t exist', 'Check it for a typo. Capital and small letters are different.', false);
  } catch {
    show('Couldn’t open the link', 'Check your connection and try again.', true);
  }
}

if (code) {
  document.title = 'Opening link…';
  document.querySelector('#home').hidden = true;
  document.querySelector('#opening').hidden = false;
  document.querySelector('#retry').addEventListener('click', open);
  // A browser may load the page in advance; wait until the person really opens it.
  if (document.prerendering) document.addEventListener('prerenderingchange', open, { once: true });
  else open();
} else {
  import('./main.js');
}

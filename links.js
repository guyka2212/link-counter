/** Reads the code from "?Ab3dE9". Apps may add "=" or "&fbclid=…" after it. */
export function codeFrom(search) {
  return search.match(/^\?([A-Za-z0-9]{6})(?:[=&]|$)/)?.[1] ?? null;
}

/** Turns "example.com" or a full address into a safe URL, or returns null. */
export function normalizeUrl(input, home) {
  let text = input.trim();
  if (!text) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) text = `https://${text}`;
  let url;
  try { url = new URL(text); } catch { return null; }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (url.username || url.password) return null;
  if (!/[^.]\.[^.]/.test(url.hostname)) return null;
  if (url.href.length > 2048) return null;
  if (url.href.startsWith(home) && codeFrom(url.search)) return null; // already a short link
  return url.href;
}

// Chat apps and search engines load a link to preview it; that is not a person opening it.
// (Cubot is a phone brand, hence the lookbehind.)
export const isBot = (agent) =>
  /(?<!cu)bot|crawl|spider|preview|facebookexternalhit|^whatsapp/i.test(agent);

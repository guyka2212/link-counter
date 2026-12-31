# Link Counter

https://guyka2212.github.io/link-counter/

Paste a web address, get a short link, and see how many devices opened it.

A device counts **once per link every 7 days**, however many times it opens the link.
If it opens the link again after 7 days, it adds one more to the count.

## How it is hosted

- **The website** is the static files in `docs/`, served by GitHub Pages
  (Settings → Pages → Deploy from a branch → `/docs`). Pushing to that branch updates the site.
- **Links and counts** are in the Supabase project `link-counter`. The site can only call the
  three functions in `supabase/migrations/`; it cannot read the tables. The key in
  `docs/api.js` is a publishable key and is safe to be public.
- `.github/workflows/keep-awake.yml` calls the database daily, because Supabase pauses free
  projects after a week without requests. GitHub turns scheduled workflows off after 60 days
  without a commit; turn it back on in the Actions tab.

## Develop

```bash
python3 -m http.server 8000 -d docs
```

This uses the real database. Run `npm test` for the website code. Run
`supabase/tests/counting.sql` in the Supabase SQL editor for the counting rules; it leaves nothing behind.

## How a device is recognised

The first time a browser opens a short link, it saves a random ID. The app stores no IP address
or personal data. This means:

- Two browsers on one phone count as two devices. So can an app's built-in browser.
- Private windows and cleared browser data count as a new device.
- Link previews from chat apps, and known bots, are not counted.

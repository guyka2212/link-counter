# Link Counter

Paste a web address, get a short link, and see how many devices opened it.

A device counts **once per link every 7 days**, however many times it opens the link.
If it opens the link again after 7 days, it adds one more to the count.

## Run it

Needs Node.js 22.13 or newer. There is nothing to install.

```bash
npm start
```

Then open http://localhost:3000. Run the tests with `npm test`.

| Setting | Default | Meaning |
| --- | --- | --- |
| `PORT` | `3000` | Port to listen on |
| `DB_PATH` | `data/links.db` | SQLite file that holds the links and counts |

## Put it online

Use any host that runs Node or the included `Dockerfile` **and keeps files on disk**
(a VPS, or Railway, Render or Fly.io with a volume). Point `DB_PATH` at the
persistent disk; otherwise links and counts vanish on each deploy. Serverless hosts such as
Vercel won't work with the SQLite file.

Short links use whatever domain the site runs on, so a short domain gives short links.
Serve it over HTTPS, with the proxy sending `X-Forwarded-Proto`.

## How a device is recognised

The first time a browser opens a short link it gets a random ID in a cookie.
No IP address or personal data is stored. This means:

- Two browsers on one phone count as two devices. So can an app's built-in browser.
- Private windows and cleared cookies count as a new device.
- Link previews from chat apps, and known bots, are not counted.

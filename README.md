# Link Counter

https://guyka2212.github.io/link-counter/

Paste a web address, get a short link, and see how many devices opened it.

A device counts **once per link every 7 days**, however many times it opens the link.
If it opens the link again after 7 days, it adds one more to the count.

## Accounts

People can use the site without an account; their links are then listed only in that browser.
With an account (username and password), the list follows them to any device. Signing in moves
the links kept in that browser into the account.

There is no email, so a forgotten password can't be reset from the site. The owner can set a new
one in the Supabase SQL editor:

```sql
update private.users
set password_hash = extensions.crypt('new password', extensions.gen_salt('bf', 10)), tries = 0
where lower(username) = lower('their name');
```

Passwords are stored as bcrypt hashes and sessions as SHA-256 hashes. After 10 wrong passwords
in 15 minutes, an account can't be signed in to until the 15 minutes pass.

## How it is hosted

- **The website** is the static files in the top folder, served by GitHub Pages
  (Settings → Pages → Deploy from a branch → `/ (root)`). Pushing to that branch updates the site.
- **Links and counts** are in the Supabase project `link-counter`. The site can only call the
  public functions in `supabase/migrations/`; it cannot read the tables. The key in
  `api.js` is a publishable key and is safe to be public.
- `.github/workflows/keep-awake.yml` calls the database daily, because Supabase pauses free
  projects after a week without requests. GitHub turns scheduled workflows off after 60 days
  without a commit; turn it back on in the Actions tab.

## Develop

```bash
python3 -m http.server 8000
```

This uses the real database. Run `npm test` for the website code. Run
`supabase/tests/counting.sql` in the Supabase SQL editor for the counting rules; it leaves nothing behind.

## How a device is recognised

The first time a browser opens a short link, it saves a random ID. The app stores no IP address
or personal data. This means:

- Two browsers on one phone count as two devices. So can an app's built-in browser.
- Private windows and cleared browser data count as a new device.
- Link previews from chat apps, and known bots, are not counted.

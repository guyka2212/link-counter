// The key is meant to be public: it can only call the public functions in supabase/migrations.
const URL_BASE = 'https://umwjaaczedbdavohmnin.supabase.co/rest/v1/rpc/';
const KEY = 'sb_publishable_JDWoW6lHQ3cY7If4iTGf7w_nAOcQklI';

export async function rpc(name, args) {
  const res = await fetch(URL_BASE + name, {
    method: 'POST',
    headers: { apikey: KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });
  if (!res.ok) throw Object.assign(new Error(`${name}: ${res.status}`), { status: res.status });
  return res.status === 204 ? null : res.json();
}

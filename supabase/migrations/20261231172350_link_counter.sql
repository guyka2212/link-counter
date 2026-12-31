-- Tables live in a schema the web API cannot see. The website can only call
-- the three functions at the bottom.
create schema private;

create table private.links (
  code       text primary key,
  token      text not null unique,  -- secret: whoever has it can see the count
  url        text not null,
  created_at timestamptz not null default now()
);

-- One row per device per link.
create table private.devices (
  code         text not null references private.links (code) on delete cascade,
  device       uuid not null,
  last_counted timestamptz not null default now(),
  times        integer not null default 1,
  primary key (code, device)
);

alter table private.links enable row level security;
alter table private.devices enable row level security;

create function public.create_link(p_url text) returns json
language plpgsql security definer set search_path = '' as $$
declare
  -- No 0/O/1/l/I, so a code can be read aloud or typed by hand.
  alphabet constant text := '23456789abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ';
  v_code  text;
  v_token text := replace(gen_random_uuid()::text, '-', '');
begin
  if p_url is null or length(p_url) > 2048
     or p_url !~* '^https?://[^/?#@[:space:]]+\.[^/?#@[:space:]]+([/?#][^[:space:]]*)?$' then
    raise exception 'invalid url' using errcode = '22023';
  end if;
  loop
    select string_agg(substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1), '')
      into v_code from generate_series(1, 6);
    insert into private.links (code, token, url) values (v_code, v_token, p_url)
      on conflict (code) do nothing;
    exit when found;
  end loop;
  return json_build_object('code', v_code, 'token', v_token);
end $$;

-- Returns the address for a code (null if unknown) and counts the device,
-- unless this link already counted it in the last 7 days.
-- A null device (a preview bot) is never counted.
create function public.open_link(p_code text, p_device uuid default null) returns text
language plpgsql security definer set search_path = '' as $$
declare v_url text;
begin
  select url into v_url from private.links where code = p_code;
  if v_url is not null and p_device is not null then
    insert into private.devices as d (code, device) values (p_code, p_device)
      on conflict (code, device) do update
        set last_counted = now(), times = d.times + 1
        where d.last_counted <= now() - interval '7 days';
  end if;
  return v_url;
end $$;

create function public.link_stats(p_tokens text[]) returns table (
  token text, code text, url text, created_at timestamptz, count bigint, this_week bigint)
language sql stable security definer set search_path = '' as $$
  select l.token, l.code, l.url, l.created_at,
         coalesce(sum(d.times), 0),
         count(d.device) filter (where d.last_counted > now() - interval '7 days')
  from private.links l left join private.devices d on d.code = l.code
  where l.token = any (p_tokens[1:500])
  group by l.code
$$;

revoke execute on function public.create_link(text), public.open_link(text, uuid),
  public.link_stats(text[]) from public, authenticated;
grant execute on function public.create_link(text), public.open_link(text, uuid),
  public.link_stats(text[]) to anon;

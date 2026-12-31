-- Username and password accounts. An account is a saved list of links that
-- can be opened from any device.
create table private.users (
  id            bigint generated always as identity primary key,
  username      text not null,
  password_hash text not null,           -- bcrypt
  tries         integer not null default 0,
  tries_since   timestamptz not null default now(),
  created_at    timestamptz not null default now()
);
create unique index users_username on private.users (lower(username));

create table private.sessions (
  token_hash bytea primary key,          -- the token itself is only in the browser
  user_id    bigint not null references private.users (id) on delete cascade,
  expires_at timestamptz not null default now() + interval '1 year'
);
create index sessions_user on private.sessions (user_id);

create table private.saved_links (
  user_id  bigint not null references private.users (id) on delete cascade,
  code     text not null references private.links (code) on delete cascade,
  saved_at timestamptz not null default now(),
  primary key (user_id, code)
);
create index saved_links_code on private.saved_links (code);

alter table private.users enable row level security;
alter table private.sessions enable row level security;
alter table private.saved_links enable row level security;

create function private.start_session(p_user private.users) returns json
language plpgsql set search_path = '' as $$
declare v_token text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  delete from private.sessions where user_id = p_user.id and expires_at < now();
  insert into private.sessions (token_hash, user_id) values (sha256(v_token::bytea), p_user.id);
  return json_build_object('session', v_token, 'username', p_user.username);
end $$;

-- The user a session belongs to. Answers HTTP 401 if it is unknown or expired.
create function private.user_of(p_session text) returns bigint
language plpgsql stable set search_path = '' as $$
declare v_id bigint;
begin
  select user_id into v_id from private.sessions
    where token_hash = sha256(p_session::bytea) and expires_at > now();
  if v_id is null then raise sqlstate 'PT401' using message = 'not signed in'; end if;
  return v_id;
end $$;

-- Returns {session, username}, or {error}: username, password or taken.
create function public.sign_up(p_username text, p_password text) returns json
language plpgsql security definer set search_path = '' as $$
declare v_user private.users;
begin
  if p_username is null or p_username !~ '^[[:alnum:]_.-]{3,30}$' then
    return json_build_object('error', 'username');
  end if;
  -- bcrypt ignores everything after 72 bytes
  if p_password is null or length(p_password) < 8 or octet_length(p_password) > 72 then
    return json_build_object('error', 'password');
  end if;
  insert into private.users (username, password_hash)
    values (p_username, extensions.crypt(p_password, extensions.gen_salt('bf', 10)))
    on conflict do nothing returning * into v_user;
  if v_user.id is null then return json_build_object('error', 'taken'); end if;
  return private.start_session(v_user);
end $$;

-- Returns {session, username}, or {error}: wrong or wait.
-- Allows 10 tries per account every 15 minutes. Errors are returned, not
-- raised, because raising would undo the count of tries.
create function public.log_in(p_username text, p_password text) returns json
language plpgsql security definer set search_path = '' as $$
declare v_user private.users;
begin
  update private.users set
      tries = case when tries_since < now() - interval '15 minutes' then 1 else tries + 1 end,
      tries_since = case when tries_since < now() - interval '15 minutes' then now() else tries_since end
    where lower(username) = lower(p_username) returning * into v_user;
  if v_user.id is null then return json_build_object('error', 'wrong'); end if;
  if v_user.tries > 10 then return json_build_object('error', 'wait'); end if;
  if extensions.crypt(p_password, v_user.password_hash) is distinct from v_user.password_hash then
    return json_build_object('error', 'wrong');
  end if;
  update private.users set tries = 0 where id = v_user.id;
  return private.start_session(v_user);
end $$;

create function public.log_out(p_session text) returns void
language sql security definer set search_path = '' as $$
  delete from private.sessions where token_hash = sha256(p_session::bytea)
$$;

-- Adds links to the account. A link's secret token proves the person may see it.
create function public.save_links(p_session text, p_tokens text[]) returns void
language plpgsql security definer set search_path = '' as $$
declare v_id bigint := private.user_of(p_session);
begin
  insert into private.saved_links (user_id, code)
    select v_id, code from private.links where token = any (p_tokens)
    on conflict do nothing;
end $$;

create function public.my_links(p_session text) returns table (
  token text, code text, url text, created_at timestamptz, count bigint, this_week bigint)
language plpgsql stable security definer set search_path = '' as $$
declare v_id bigint := private.user_of(p_session);
begin
  return query select * from public.link_stats(array(
    select l.token from private.saved_links s join private.links l on l.code = s.code
    where s.user_id = v_id order by s.saved_at desc limit 500)) as t
  order by t.created_at desc;
end $$;

revoke execute on function private.start_session(private.users), private.user_of(text),
  public.sign_up(text, text), public.log_in(text, text), public.log_out(text),
  public.save_links(text, text[]), public.my_links(text) from public, authenticated;
grant execute on function public.sign_up(text, text), public.log_in(text, text),
  public.log_out(text), public.save_links(text, text[]), public.my_links(text) to anon;

-- Checks the counting rules, then undoes everything. An error means a failure.
begin;
do $$
declare
  link json; t text; c text;
  phone uuid := gen_random_uuid(); s record; bad text;
begin
  link := public.create_link('https://example.com/a?b=1');
  t := link->>'token'; c := link->>'code';

  for i in 1..20 loop
    assert public.open_link(c, phone) = 'https://example.com/a?b=1', 'returns the address';
  end loop;
  select * into s from public.link_stats(array[t]);
  assert s.count = 1, '20 opens count once';

  perform public.open_link(c, gen_random_uuid());
  perform public.open_link(c, null);
  select * into s from public.link_stats(array[t]);
  assert s.count = 2 and s.this_week = 2, 'another device adds one, a bot does not';

  update private.devices set last_counted = now() - interval '6 days 23 hours' where device = phone and code = c;
  perform public.open_link(c, phone);
  select * into s from public.link_stats(array[t]);
  assert s.count = 2, 'not again before 7 days';

  update private.devices set last_counted = now() - interval '7 days' where device = phone and code = c;
  perform public.open_link(c, phone);
  perform public.open_link(c, phone);
  select * into s from public.link_stats(array[t]);
  assert s.count = 3, 'once more after 7 days';

  assert public.open_link('nope00', phone) is null, 'unknown code';
  assert not exists (select from public.link_stats(array[c])), 'a public code does not reveal stats';

  foreach bad in array array['javascript:alert(1)', 'ftp://a.com', 'https://localhost', 'https://u:p@a.com', 'https://a.com/x y'] loop
    begin
      perform public.create_link(bad);
      raise exception using errcode = 'P0004', message = 'accepted ' || bad;
    exception when invalid_parameter_value then null;
    end;
  end loop;
end $$;
rollback;

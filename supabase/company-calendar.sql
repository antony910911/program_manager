-- Mothership × company calendar (read-only): run this once in Supabase → SQL Editor → New query → Run
-- (after schema.sql). Safe to run again.
--
-- For company calendars Mothership's cloud can't reach (e.g. an Exchange server inside the company network),
-- the person's iPhone sends the events instead: a Shortcuts automation reads the next weeks from the phone's
-- calendar a few times a day and posts them to company_calendar_push() with a private connection code that
-- Mothership generates (設定 › 擴充分頁 › 公司行事曆). Each push replaces that person's upcoming events, so
-- events deleted or moved at work disappear here too; events that already ended are kept for 62 days, so the
-- month view still shows the earlier part of the month (the phone only sends what is still to come). Nothing is ever written back to the company calendar.

create table if not exists public.company_calendar_keys (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  key text not null unique check (length(key) >= 24),
  created_at timestamptz not null default now()
);

create table if not exists public.company_calendar (
  user_id uuid primary key references auth.users (id) on delete cascade,
  events jsonb not null default '[]'::jsonb,
  received_at timestamptz not null default now()
);

-- Added with the ready-made Shortcut, which sends every calendar on the phone: the person ticks which ones to keep.
-- calendars: names to keep (null = not chosen yet, keep none); events without a calendar name are always kept
-- (a hand-built Shortcut that already picks the calendar). seen: every calendar name the phone has sent.
alter table public.company_calendar_keys add column if not exists calendars text[];
alter table public.company_calendar add column if not exists seen text[] not null default '{}';

grant select, insert, update, delete on public.company_calendar_keys to authenticated;
grant select, delete on public.company_calendar to authenticated;

alter table public.company_calendar_keys enable row level security;
alter table public.company_calendar enable row level security;

drop policy if exists "read own key" on public.company_calendar_keys;
drop policy if exists "insert own key" on public.company_calendar_keys;
drop policy if exists "update own key" on public.company_calendar_keys;
drop policy if exists "delete own key" on public.company_calendar_keys;
drop policy if exists "read own events" on public.company_calendar;
drop policy if exists "delete own events" on public.company_calendar;

create policy "read own key" on public.company_calendar_keys
  for select to authenticated using (auth.uid() = user_id);
create policy "insert own key" on public.company_calendar_keys
  for insert to authenticated with check (auth.uid() = user_id);
create policy "update own key" on public.company_calendar_keys
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "delete own key" on public.company_calendar_keys
  for delete to authenticated using (auth.uid() = user_id);

-- Nobody writes events directly; only company_calendar_push() below does.
create policy "read own events" on public.company_calendar
  for select to authenticated using (auth.uid() = user_id);
create policy "delete own events" on public.company_calendar
  for delete to authenticated using (auth.uid() = user_id);

-- p_events: a JSON array of { title, start, end, allDay, location, calendar }, that array as a JSON string, or
-- text with one such JSON object per line (what the ready-made Shortcut sends). Only those fields are kept, and
-- only for the calendars the person ticked.
-- An event's start/end as a time, or null when it can't be read.
create or replace function public.company_calendar_ts(v text)
returns timestamptz
language plpgsql
stable
set search_path = public
as $$
begin
  return v::timestamptz;
exception when others then
  return null;
end;
$$;

-- One line of the Shortcut's text as JSON, or null when that line isn't valid JSON (so one broken event, e.g. a
-- title with a stray quote, doesn't make the whole push fail).
create or replace function public.company_calendar_json(v text)
returns jsonb
language plpgsql
immutable
set search_path = public
as $$
begin
  return v::jsonb;
exception when others then
  return null;
end;
$$;

create or replace function public.company_calendar_push(p_key text, p_events jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  owner uuid;
  evs jsonb := p_events;
  kept jsonb;
  wanted text[];
  names text[];
  raw text;
begin
  select user_id, calendars into owner, wanted from public.company_calendar_keys where key = p_key;
  if owner is null then
    raise exception 'invalid connection code' using errcode = '28000';
  end if;
  if jsonb_typeof(evs) = 'string' then
    raw := evs #>> '{}';
    if octet_length(raw) > 512000 then
      raise exception 'too many events' using errcode = '22023';
    end if;
    begin
      evs := raw::jsonb;
    exception when others then
      -- One JSON object per line.
      select coalesce(jsonb_agg(j), '[]'::jsonb) into evs
        from regexp_split_to_table(raw, E'\r?\n') line
        cross join lateral public.company_calendar_json(line) j
        where btrim(line) like '{%' and j is not null;
    end;
    if jsonb_typeof(evs) = 'object' and not evs ? 'events' then
      evs := jsonb_build_array(evs);
    end if;
  end if;
  if jsonb_typeof(evs) = 'object' and evs ? 'events' then
    evs := evs -> 'events';
  end if;
  if evs is null or jsonb_typeof(evs) <> 'array' then
    raise exception 'events must be a list' using errcode = '22023';
  end if;
  if jsonb_array_length(evs) > 1000 or octet_length(evs::text) > 512000 then
    raise exception 'too many events' using errcode = '22023';
  end if;
  select coalesce(array_agg(distinct left(e ->> 'calendar', 200)), '{}')
    into names
    from jsonb_array_elements(evs) e
    where jsonb_typeof(e) = 'object' and coalesce(e ->> 'calendar', '') <> '';
  select coalesce(jsonb_agg(jsonb_build_object(
      'title', left(coalesce(e ->> 'title', ''), 300),
      'start', left(coalesce(e ->> 'start', ''), 40),
      'end', left(coalesce(e ->> 'end', ''), 40),
      'allDay', coalesce(e ->> 'allDay', 'false'),
      'location', left(coalesce(e ->> 'location', ''), 300))), '[]'::jsonb)
    into kept
    from jsonb_array_elements(evs) e
    where jsonb_typeof(e) = 'object'
      and (coalesce(e ->> 'calendar', '') = '' or left(e ->> 'calendar', 200) = any (coalesce(wanted, '{}')));
  -- Keep what already ended (the phone no longer sends it), unless the new push has the same event.
  select kept || coalesce(jsonb_agg(o), '[]'::jsonb)
    into kept
    from public.company_calendar c, jsonb_array_elements(c.events) o
    where c.user_id = owner
      and coalesce(public.company_calendar_ts(o ->> 'end'), public.company_calendar_ts(o ->> 'start')) < now()
      and public.company_calendar_ts(o ->> 'start') > now() - interval '62 days'
      and not kept @> jsonb_build_array(o);
  insert into public.company_calendar (user_id, events, seen, received_at) values (owner, kept, names, now())
    on conflict (user_id) do update set events = excluded.events, seen = excluded.seen, received_at = excluded.received_at;
  return jsonb_build_object('ok', true, 'count', jsonb_array_length(kept), 'calendars', to_jsonb(names));
end;
$$;

revoke all on function public.company_calendar_push(text, jsonb) from public;
grant execute on function public.company_calendar_push(text, jsonb) to anon, authenticated;

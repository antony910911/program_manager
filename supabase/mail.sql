-- Mothership × Outlook e-mails: run this once in Supabase → SQL Editor → New query → Run
-- (after schema.sql and inbox.sql). Safe to run again.
--
-- A Power Automate cloud flow in the person's Microsoft 365 ("When a new email arrives (V3)" → HTTP) posts each
-- matching e-mail to mail_push() with a private code that Mothership generates (設定 › Outlook 郵件). The e-mail
-- waits in the same inbox table Beamup uses; Mothership (or the background sync, when it is set up) turns it into
-- a card in a top list and deletes the row. The code can only add e-mails: it reads nothing back. Making a new
-- code in Mothership cuts off the old one.

do $$
begin
  if to_regclass('public.inbox') is null then
    raise exception '請先執行 supabase/inbox.sql，再執行這個檔案';
  end if;
end $$;

create table if not exists public.mail_keys (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  key text not null unique check (length(key) >= 24),
  created_at timestamptz not null default now()
);

grant select, insert, update, delete on public.mail_keys to authenticated;
alter table public.mail_keys enable row level security;

drop policy if exists "read own key" on public.mail_keys;
drop policy if exists "insert own key" on public.mail_keys;
drop policy if exists "update own key" on public.mail_keys;
drop policy if exists "delete own key" on public.mail_keys;

create policy "read own key" on public.mail_keys
  for select to authenticated using (auth.uid() = user_id);
create policy "insert own key" on public.mail_keys
  for insert to authenticated with check (auth.uid() = user_id);
create policy "update own key" on public.mail_keys
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "delete own key" on public.mail_keys
  for delete to authenticated using (auth.uid() = user_id);

-- p_mail: { id, subject, from, received, body, list?, due? } as an object, or that object as a JSON string.
-- Only those fields are kept, each cut to size (the body to 200,000 characters; the card keeps the first 20,000
-- after the HTML is turned into text). { "type": "ping" } only checks the code.
create or replace function public.mail_push(p_key text, p_mail jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  owner uuid;
  m jsonb := p_mail;
  item jsonb;
  mail_id text;
  sender text;
begin
  select user_id into owner from public.mail_keys where key = p_key;
  if owner is null then
    raise exception 'invalid connection code' using errcode = '28000';
  end if;
  if jsonb_typeof(m) = 'string' then
    begin
      m := (m #>> '{}')::jsonb;
    exception when others then
      raise exception 'p_mail must be a JSON object' using errcode = '22023';
    end;
  end if;
  if m is null or jsonb_typeof(m) <> 'object' then
    raise exception 'p_mail must be a JSON object' using errcode = '22023';
  end if;
  if m ->> 'type' = 'ping' then
    return jsonb_build_object('ok', true);
  end if;
  if octet_length(m::text) > 3000000 then
    raise exception 'e-mail too large' using errcode = '22023';
  end if;
  -- "from" may come as text or as Outlook's { emailAddress: { name, address } }.
  sender := case jsonb_typeof(m -> 'from')
    when 'string' then m ->> 'from'
    when 'object' then concat_ws(' ', nullif(m #>> '{from,emailAddress,name}', ''),
                                 '<' || nullif(m #>> '{from,emailAddress,address}', '') || '>')
    else '' end;
  -- Without a message id, the same subject, sender and time count as the same e-mail.
  mail_id := left(coalesce(nullif(btrim(m ->> 'id'), ''),
                           'h:' || md5(coalesce(m ->> 'subject', '') || '|' || coalesce(sender, '') || '|' || coalesce(m ->> 'received', ''))), 400);
  item := jsonb_build_object(
    'type', 'mail',
    'id', mail_id,
    'subject', left(coalesce(m ->> 'subject', ''), 500),
    'from', left(coalesce(sender, ''), 300),
    'received', left(coalesce(m ->> 'received', ''), 60),
    'body', left(coalesce(case jsonb_typeof(m -> 'body') when 'object' then m #>> '{body,content}' else m ->> 'body' end, ''), 200000),
    'list', left(btrim(coalesce(m ->> 'list', '')), 100),
    'due', left(coalesce(m ->> 'due', ''), 10));
  -- A flow that runs twice before Mothership takes the first one in.
  if exists (select 1 from public.inbox where user_id = owner and payload ->> 'type' = 'mail' and payload ->> 'id' = mail_id) then
    return jsonb_build_object('ok', true, 'duplicate', true);
  end if;
  insert into public.inbox (user_id, payload) values (owner, item);
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.mail_push(text, jsonb) from public;
grant execute on function public.mail_push(text, jsonb) to anon, authenticated;

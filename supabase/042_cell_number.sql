-- Before go-live: a cell number at sign-up, one number per profile, and a safe way to change it.
-- Run once in the Supabase dashboard: SQL Editor, paste, Run. Safe to run again.
--
--  * The cell number is given at sign-up and kept on the person's profile. Only that person
--    can read their own profile row, so the number is never public.
--  * One number, one profile: a unique key on profiles.phone.
--  * The number can no longer be changed with a plain profile update. To change it the person
--    answers their security question, then proves they hold the registered email with the
--    6-digit code Supabase Auth emails them. finish_cell_change() checks that the session was
--    made with that code, after the change was asked for.

create extension if not exists pgcrypto with schema extensions;

create unique index if not exists profiles_phone_once on public.profiles (phone) where phone is not null;

-- The app may still change name, role and email setting, but not the number.
revoke update on public.profiles from authenticated;
grant update (full_name, role, email_notifications) on public.profiles to authenticated;

-- ---------------------------------------------------------------- security question

create table if not exists public.account_security (
  -- Deferred, so the row can be written while the account itself is still being created.
  user_id uuid primary key references auth.users (id) on delete cascade deferrable initially deferred,
  question text not null check (question in ('school', 'street', 'friend', 'granny', 'teacher')),
  answer_hash text not null,
  wrong_tries integer not null default 0,
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.account_security enable row level security;
revoke all on public.account_security from anon, authenticated;

create table if not exists public.cell_changes (
  user_id uuid primary key references auth.users (id) on delete cascade,
  new_phone text not null check (new_phone ~ '^\+27[6-8][0-9]{8}$'),
  created_at timestamptz not null default now()
);
alter table public.cell_changes enable row level security;
revoke all on public.cell_changes from anon, authenticated;

create or replace function public.clean_answer(answer text)
returns text language sql immutable set search_path = '' as $$
  select lower(regexp_replace(btrim(coalesce(answer, '')), '\s+', ' ', 'g'));
$$;
revoke all on function public.clean_answer(text) from public, anon, authenticated;

-- Sign-up sends the security question and answer with the account. The answer is kept only
-- as a hash, and is taken out of the account's details before they are stored.
create or replace function public.keep_signup_secret()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  q text;
  a text;
begin
  if new.raw_user_meta_data is null or not (new.raw_user_meta_data ? 'security_answer') then return new; end if;
  q := new.raw_user_meta_data ->> 'security_question';
  a := public.clean_answer(new.raw_user_meta_data ->> 'security_answer');
  new.raw_user_meta_data := new.raw_user_meta_data - 'security_answer' - 'security_question';
  begin
    if q in ('school', 'street', 'friend', 'granny', 'teacher') and char_length(a) between 2 and 80 then
      insert into public.account_security (user_id, question, answer_hash)
      values (new.id, q, extensions.crypt(a, extensions.gen_salt('bf')))
      on conflict (user_id) do nothing;
    end if;
  exception when others then
    null; -- never stop a sign-up or a log-in over this; the person can set it in Profile
  end;
  return new;
end;
$$;
revoke all on function public.keep_signup_secret() from public, anon, authenticated;

drop trigger if exists keep_signup_secret on auth.users;
create trigger keep_signup_secret
  before insert or update of raw_user_meta_data on auth.users
  for each row execute function public.keep_signup_secret();

-- A new account gets its profile, with the cell number given at sign-up. A number already
-- on another profile stops the sign-up (the unique key above).
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  wanted_role text := new.raw_user_meta_data ->> 'role';
  version text := new.raw_user_meta_data ->> 'terms_version';
  cell text := new.raw_user_meta_data ->> 'phone';
begin
  insert into public.profiles (id, full_name, role, phone)
  values (
    new.id,
    left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 80),
    case when wanted_role in ('buyer', 'seller') then wanted_role else 'buyer' end,
    case when cell ~ '^\+27[6-8][0-9]{8}$' then cell end
  )
  on conflict (id) do nothing;
  if version ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    insert into public.terms_acceptances (user_id, doc, version, accepted_at)
    values (new.id, 'terms', version, new.created_at), (new.id, 'privacy', version, new.created_at)
    on conflict do nothing;
  end if;
  return new;
end;
$$;
revoke all on function public.handle_new_user() from public, anon, authenticated;

-- ---------------------------------------------------------------- what the app calls

-- Asked before sign-up, so the form can say "already used" instead of a vague error.
create or replace function public.cell_number_taken(cell text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.phone = cell);
$$;
revoke all on function public.cell_number_taken(text) from public;
grant execute on function public.cell_number_taken(text) to anon, authenticated;

-- The person's own question (never the answer), or null when none is set.
create or replace function public.my_security_question()
returns text language sql stable security definer set search_path = '' as $$
  select s.question from public.account_security s where s.user_id = auth.uid();
$$;
revoke all on function public.my_security_question() from public, anon;
grant execute on function public.my_security_question() to authenticated;

-- Accounts made before this rule set their question once, in Profile.
create or replace function public.set_security_question(q text, answer text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  a text := public.clean_answer(answer);
begin
  if uid is null then raise exception 'Log in first' using errcode = '42501'; end if;
  if q is null or q not in ('school', 'street', 'friend', 'granny', 'teacher') then return 'bad_question'; end if;
  if char_length(a) not between 2 and 80 then return 'bad_answer'; end if;
  if exists (select 1 from public.account_security s where s.user_id = uid) then return 'already_set'; end if;
  insert into public.account_security (user_id, question, answer_hash) values (uid, q, extensions.crypt(a, extensions.gen_salt('bf')));
  return 'ok';
end;
$$;
revoke all on function public.set_security_question(text, text) from public, anon;
grant execute on function public.set_security_question(text, text) to authenticated;

-- Accounts made before this rule, with no number yet, add their first number directly.
create or replace function public.set_my_cell(cell text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Log in first' using errcode = '42501'; end if;
  if cell is null or cell !~ '^\+27[6-8][0-9]{8}$' then return 'bad_phone'; end if;
  if exists (select 1 from public.profiles p where p.id = uid and p.phone is not null) then return 'has_number'; end if;
  begin
    update public.profiles set phone = cell where id = uid;
  exception when unique_violation then
    return 'cell_taken';
  end;
  return 'ok';
end;
$$;
revoke all on function public.set_my_cell(text) from public, anon;
grant execute on function public.set_my_cell(text) to authenticated;

-- Step 1 of changing the number: the security answer and the new number. Five wrong answers
-- lock the change for 30 minutes. Answers a word, so wrong tries are kept (not rolled back).
create or replace function public.start_cell_change(answer text, cell text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  sec public.account_security;
begin
  if uid is null then raise exception 'Log in first' using errcode = '42501'; end if;
  select * into sec from public.account_security s where s.user_id = uid for update;
  if not found then return 'no_question'; end if;
  if sec.locked_until is not null and sec.locked_until > now() then return 'locked'; end if;
  if extensions.crypt(public.clean_answer(answer), sec.answer_hash) <> sec.answer_hash then
    if sec.wrong_tries + 1 >= 5 then
      update public.account_security set wrong_tries = 0, locked_until = now() + interval '30 minutes', updated_at = now() where user_id = uid;
      return 'locked';
    end if;
    update public.account_security set wrong_tries = sec.wrong_tries + 1, updated_at = now() where user_id = uid;
    return 'wrong_answer';
  end if;
  update public.account_security set wrong_tries = 0, locked_until = null, updated_at = now() where user_id = uid;
  if cell is null or cell !~ '^\+27[6-8][0-9]{8}$' then return 'bad_phone'; end if;
  if exists (select 1 from public.profiles p where p.id = uid and p.phone = cell) then return 'same'; end if;
  if exists (select 1 from public.profiles p where p.phone = cell) then return 'cell_taken'; end if;
  insert into public.cell_changes (user_id, new_phone, created_at) values (uid, cell, now())
  on conflict (user_id) do update set new_phone = excluded.new_phone, created_at = excluded.created_at;
  return 'ok';
end;
$$;
revoke all on function public.start_cell_change(text, text) from public, anon;
grant execute on function public.start_cell_change(text, text) to authenticated;

-- Step 2: after the person typed the code from their email. The session must have been made
-- with an emailed code ("otp") after step 1, and within 15 minutes of it.
create or replace function public.finish_cell_change()
returns text language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  ask public.cell_changes;
  proven boolean;
begin
  if uid is null then raise exception 'Log in first' using errcode = '42501'; end if;
  select * into ask from public.cell_changes c where c.user_id = uid;
  if not found then return 'nothing'; end if;
  if ask.created_at < now() - interval '15 minutes' then
    delete from public.cell_changes where user_id = uid;
    return 'expired';
  end if;
  select exists (
    select 1 from jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) m
    where m ->> 'method' = 'otp' and (m ->> 'timestamp')::numeric >= extract(epoch from ask.created_at) - 5
  ) into proven;
  if not proven then return 'no_code'; end if;
  begin
    update public.profiles set phone = ask.new_phone where id = uid;
  exception when unique_violation then
    delete from public.cell_changes where user_id = uid;
    return 'cell_taken';
  end;
  delete from public.cell_changes where user_id = uid;
  return 'ok';
end;
$$;
revoke all on function public.finish_cell_change() from public, anon;
grant execute on function public.finish_cell_change() to authenticated;

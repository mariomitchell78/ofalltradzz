-- Phase 4: provider tools.
-- Client profiles (private notes, tags, rebook date), a shared product catalog,
-- formulas, a waitlist, manual revenue entries, a booking link handle, and a Pro
-- interest test. No money moves anywhere in this file.

-- ---------- Slice 1 and 3: client profiles and rebooking ----------
-- Private to the provider. The client never sees these columns (provider_clients is
-- provider-only under RLS already).
alter table public.provider_clients
  add column private_note text check (char_length(private_note) <= 2000),
  add column tags text[] not null default '{}'
    check (cardinality(tags) <= 10 and array_position(tags, null) is null),
  add column rebook_due_on date;
create function public.valid_tags(p text[]) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(bool_and(char_length(btrim(t)) between 1 and 24), true) from unnest(p) t
$$;
alter table public.provider_clients add constraint provider_clients_tags_valid check (public.valid_tags(tags));
grant update (private_note, tags, rebook_due_on) on public.provider_clients to authenticated;

-- Remember the listed price when an appointment is made, so the revenue estimate
-- does not change when a provider edits a price later.
alter table public.appointments add column price_cents int check (price_cents between 0 and 10000000);
create function public.appointments_snapshot_price() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.service_id is not null and (tg_op = 'INSERT' or new.service_id is distinct from old.service_id) then
    select s.price_cents into new.price_cents from public.services s where s.id = new.service_id;
  end if;
  return new;
end $$;
create trigger appointments_price before insert or update of service_id on public.appointments
  for each row execute function public.appointments_snapshot_price();
update public.appointments a set price_cents = s.price_cents from public.services s where s.id = a.service_id and a.price_cents is null;

-- ---------- Slice 2: products and formulas ----------
create table public.products (
  id uuid primary key default gen_random_uuid(),
  created_by uuid references public.profiles (id) on delete set null,
  brand text not null check (char_length(btrim(brand)) between 1 and 60),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  category text not null check (category in ('color', 'developer', 'lightener', 'treatment', 'styling', 'care', 'lash', 'nail', 'skin', 'other')),
  -- Ingredients matched against the client's shared allergies. Same words as the record.
  contains text[] not null default '{}' check (contains <@ array['PPD (hair dye)', 'Latex', 'Fragrance', 'Nickel', 'Ammonia', 'Lanolin', 'Formaldehyde', 'Adhesive (lash glue)']),
  hidden_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index products_unique on public.products (lower(btrim(brand)), lower(btrim(name)));
alter table public.products enable row level security;
create policy products_select on public.products
  for select to authenticated
  using (hidden_at is null or created_by = (select auth.uid()) or public.is_staff());
revoke all on public.products from anon, authenticated;
grant select on public.products to authenticated;

-- Providers add products through this function: it limits how fast the shared
-- catalog can grow and returns the existing product for a duplicate.
create function public.add_product(p_brand text, p_name text, p_category text, p_contains text[])
returns public.products
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v public.products;
begin
  if v_uid is null or not public.has_app_role('provider') then
    raise exception 'only providers can add products' using errcode = '42501';
  end if;
  select * into v from public.products p where lower(btrim(p.brand)) = lower(btrim(p_brand)) and lower(btrim(p.name)) = lower(btrim(p_name));
  if v.id is not null then
    return v;
  end if;
  if (select count(*) from public.products p where p.created_by = v_uid and p.created_at > now() - interval '1 day') >= 50 then
    raise exception 'rate_limited: you can add 50 products a day' using errcode = '54000';
  end if;
  insert into public.products (created_by, brand, name, category, contains)
    values (v_uid, btrim(p_brand), btrim(p_name), p_category, coalesce(p_contains, '{}'))
    returning * into v;
  return v;
end;
$$;
revoke execute on function public.add_product(text, text, text, text[]) from public, anon;
grant execute on function public.add_product(text, text, text, text[]) to authenticated;

create function public.valid_formula_items(p jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select jsonb_typeof(p) = 'array' and jsonb_array_length(p) between 1 and 20
    and not exists (
      select 1 from jsonb_array_elements(p) i
      where jsonb_typeof(i) <> 'object'
         or char_length(btrim(coalesce(i ->> 'label', ''))) not between 1 and 140
         or char_length(coalesce(i ->> 'amount', '')) > 40
         or (i ? 'product_id' and i ->> 'product_id' is not null and (i ->> 'product_id') !~ '^[0-9a-f-]{36}$')
    )
$$;

create table public.formulas (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.provider_profiles (user_id) on delete cascade,
  provider_client_id uuid not null references public.provider_clients (id) on delete cascade,
  appointment_id uuid references public.appointments (id) on delete set null,
  items jsonb not null check (public.valid_formula_items(items)),
  processing_minutes int check (processing_minutes between 0 and 600),
  notes text check (char_length(notes) <= 1000),
  created_at timestamptz not null default now()
);
create index formulas_client_idx on public.formulas (provider_client_id, created_at desc);
alter table public.formulas enable row level security;
create policy formulas_own on public.formulas
  for all to authenticated
  using (provider_id = (select auth.uid()))
  with check (
    provider_id = (select auth.uid()) and public.has_app_role('provider')
    and exists (select 1 from public.provider_clients pc where pc.id = provider_client_id and pc.provider_id = (select auth.uid()))
    and (appointment_id is null or exists (select 1 from public.appointments a where a.id = appointment_id and a.provider_id = (select auth.uid())))
  );
revoke all on public.formulas from anon, authenticated;
grant select, delete on public.formulas to authenticated;
grant insert (provider_id, provider_client_id, appointment_id, items, processing_minutes, notes) on public.formulas to authenticated;

-- ---------- Slice 4: waitlist ----------
create table public.waitlist (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.provider_profiles (user_id) on delete cascade,
  client_id uuid not null references public.profiles (id) on delete cascade,
  service_id uuid not null references public.services (id) on delete cascade,
  from_date date not null,
  to_date date not null,
  note text check (char_length(note) <= 300),
  opened_at timestamptz,
  created_at timestamptz not null default now(),
  check (from_date <= to_date and to_date <= from_date + 60)
);
create unique index waitlist_one on public.waitlist (client_id, service_id);
create index waitlist_provider_idx on public.waitlist (provider_id, from_date);
alter table public.waitlist enable row level security;
create policy waitlist_select on public.waitlist
  for select to authenticated using (client_id = (select auth.uid()) or provider_id = (select auth.uid()));
create policy waitlist_delete on public.waitlist
  for delete to authenticated using (client_id = (select auth.uid()) or provider_id = (select auth.uid()));
revoke all on public.waitlist from anon, authenticated;
grant select, delete on public.waitlist to authenticated;

create function public.join_waitlist(p_service uuid, p_from date, p_to date, p_note text default null)
returns public.waitlist
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_s public.services;
  v public.waitlist;
begin
  if v_uid is null or not public.has_app_role('client') then
    raise exception 'sign in as a client to join a waitlist' using errcode = '42501';
  end if;
  select s.* into v_s from public.services s join public.provider_profiles p on p.user_id = s.provider_id
    where s.id = p_service and s.active and p.is_public;
  if v_s.id is null or v_s.provider_id = v_uid or public.is_blocked_between(v_uid, v_s.provider_id) then
    raise exception 'that provider is not taking bookings' using errcode = '42501';
  end if;
  if p_from < current_date or p_to < p_from or p_to > p_from + 60 then
    raise exception 'pick dates from today, up to 60 days apart' using errcode = '22023';
  end if;
  if (select count(*) from public.waitlist w where w.client_id = v_uid and w.to_date >= current_date) >= 5 then
    raise exception 'you can be on 5 waitlists at a time' using errcode = '54000';
  end if;
  insert into public.waitlist (provider_id, client_id, service_id, from_date, to_date, note)
    values (v_s.provider_id, v_uid, v_s.id, p_from, p_to, nullif(btrim(p_note), ''))
    on conflict (client_id, service_id) do update set from_date = excluded.from_date, to_date = excluded.to_date, note = excluded.note, opened_at = null
    returning * into v;
  return v;
end;
$$;
revoke execute on function public.join_waitlist(uuid, date, date, text) from public, anon;
grant execute on function public.join_waitlist(uuid, date, date, text) to authenticated;

-- When a live appointment is cancelled, declined or moved, mark waitlist entries for
-- that provider and day as "a time opened". The client sees it in the app.
create function public.appointments_open_waitlist() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_day date;
begin
  if old.status in ('pending', 'confirmed')
     and (new.status in ('cancelled', 'declined') or new.starts_at <> old.starts_at) then
    select (old.starts_at at time zone p.timezone)::date into v_day from public.provider_profiles p where p.user_id = old.provider_id;
    update public.waitlist w set opened_at = now()
      where w.provider_id = old.provider_id and v_day between w.from_date and w.to_date
        and w.client_id is distinct from old.client_id;
  end if;
  return new;
end $$;
create trigger appointments_waitlist after update of status, starts_at on public.appointments
  for each row execute function public.appointments_open_waitlist();

-- ---------- Slice 6: manual revenue entries ----------
create table public.revenue_entries (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.provider_profiles (user_id) on delete cascade,
  kind text not null check (kind in ('tip', 'cash', 'product', 'other')),
  amount_cents int not null check (amount_cents between 1 and 10000000),
  occurred_on date not null,
  note text check (char_length(note) <= 200),
  appointment_id uuid references public.appointments (id) on delete set null,
  created_at timestamptz not null default now()
);
create index revenue_entries_provider_idx on public.revenue_entries (provider_id, occurred_on);
alter table public.revenue_entries enable row level security;
create policy revenue_entries_own on public.revenue_entries
  for all to authenticated
  using (provider_id = (select auth.uid()))
  with check (
    provider_id = (select auth.uid()) and public.has_app_role('provider')
    and (appointment_id is null or exists (select 1 from public.appointments a where a.id = appointment_id and a.provider_id = (select auth.uid())))
  );
revoke all on public.revenue_entries from anon, authenticated;
grant select, delete on public.revenue_entries to authenticated;
grant insert (provider_id, kind, amount_cents, occurred_on, note, appointment_id) on public.revenue_entries to authenticated;

-- ---------- Slice 7: booking link ----------
alter table public.provider_profiles
  add column handle text check (handle ~ '^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$' and handle !~ '--');
create unique index provider_profiles_handle on public.provider_profiles (handle) where handle is not null;
grant update (handle) on public.provider_profiles to authenticated;

-- ---------- Slice 8: Pro interest test ----------
-- Records that a provider tapped "Start free trial". Nothing is charged and no card
-- is asked for. Staff see only the count.
create table public.pro_interest (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  plan text not null check (plan in ('pro', 'studio')),
  created_at timestamptz not null default now()
);
alter table public.pro_interest enable row level security;
create policy pro_interest_own on public.pro_interest
  for select to authenticated using (user_id = (select auth.uid()));
create policy pro_interest_insert_own on public.pro_interest
  for insert to authenticated with check (user_id = (select auth.uid()) and public.has_app_role('provider'));
create policy pro_interest_delete_own on public.pro_interest
  for delete to authenticated using (user_id = (select auth.uid()));
revoke all on public.pro_interest from anon, authenticated;
grant select, insert (user_id, plan), delete on public.pro_interest to authenticated;

create function public.admin_pro_interest()
returns table (plan text, count bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_staff() then
    raise exception 'staff only' using errcode = '42501';
  end if;
  return query select p.plan, count(*) from public.pro_interest p group by p.plan order by p.plan;
end $$;
revoke execute on function public.admin_pro_interest() from public, anon;
grant execute on function public.admin_pro_interest() to authenticated;

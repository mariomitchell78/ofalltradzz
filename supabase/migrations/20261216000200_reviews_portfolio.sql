-- Phase 6 slice B: reviews, ratings, portfolio and years in business (prototype screens
-- Review, Portfolio, Provider, Discover).
--
-- Reviews: only a client with a completed visit can review it, once per visit, within 90 days.
-- The public sees the reviewer's first name only. Providers can reply once per review (editable).
-- Staff can hide a review with a reason, which is audited.
-- Portfolio: photos the provider chooses to publish, in a public bucket. The provider must
-- confirm the client agreed before a photo of a client goes up. Max 30 photos.

-- ---------- Years in business ----------
alter table public.provider_profiles add column started_year int check (started_year between 1950 and 2100);
grant update (started_year) on public.provider_profiles to authenticated;

-- ---------- Reviews ----------
create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  appointment_id uuid not null unique references public.appointments (id) on delete cascade,
  provider_id uuid not null references public.provider_profiles (user_id) on delete cascade,
  client_id uuid not null references public.profiles (id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  body text check (char_length(body) <= 1000),
  -- "What stood out?" chips from the prototype's Review screen.
  tags text[] not null default '{}' check (tags <@ array['read_record', 'gentle', 'on_time', 'clean', 'value']::text[]),
  reply text check (char_length(reply) between 1 and 1000),
  replied_at timestamptz,
  hidden_at timestamptz,
  hidden_reason text check (char_length(hidden_reason) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index reviews_provider_idx on public.reviews (provider_id, created_at desc);
create index reviews_client_idx on public.reviews (client_id);
alter table public.reviews enable row level security;
revoke all on public.reviews from anon, authenticated;
-- Both sides can read their own rows directly; everything else goes through the functions below.
create policy reviews_own on public.reviews for select to authenticated
  using (client_id = (select auth.uid()) or provider_id = (select auth.uid()));
grant select on public.reviews to authenticated;

create function public.submit_review(p_appointment uuid, p_rating int, p_body text default null, p_tags text[] default '{}')
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); a public.appointments; v_id uuid;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select * into a from public.appointments where id = p_appointment;
  if a.id is null or a.client_id is distinct from v_uid then raise exception 'not your visit' using errcode = '42501'; end if;
  if a.status <> 'completed' then raise exception 'review_not_completed: you can review a visit once it is marked done' using errcode = 'P0001'; end if;
  if a.ends_at < now() - interval '90 days' then raise exception 'review_too_late: reviews close 90 days after the visit' using errcode = 'P0001'; end if;
  if p_rating is null or p_rating not between 1 and 5 then raise exception 'pick 1 to 5 stars' using errcode = '22023'; end if;
  insert into public.reviews (appointment_id, provider_id, client_id, rating, body, tags)
    values (a.id, a.provider_id, v_uid, p_rating, nullif(btrim(coalesce(p_body, '')), ''), coalesce(p_tags, '{}'))
  on conflict (appointment_id) do update set rating = excluded.rating, body = excluded.body, tags = excluded.tags, updated_at = now()
  returning id into v_id;
  return v_id;
end $$;

create function public.delete_my_review(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.reviews where id = p_id and client_id = (select auth.uid());
  if not found then raise exception 'not your review' using errcode = '42501'; end if;
end $$;

create function public.reply_to_review(p_id uuid, p_reply text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.reviews set reply = nullif(btrim(coalesce(p_reply, '')), ''),
    replied_at = case when nullif(btrim(coalesce(p_reply, '')), '') is null then null else now() end, updated_at = now()
  where id = p_id and provider_id = (select auth.uid());
  if not found then raise exception 'not your review' using errcode = '42501'; end if;
end $$;

-- Public list for a live provider: first name only, hidden reviews left out.
create function public.provider_reviews(p_provider uuid, p_limit int default 20)
returns table (id uuid, rating smallint, body text, tags text[], reply text, replied_at timestamptz, created_at timestamptz, reviewer text, service_name text, mine boolean)
language sql stable security definer set search_path = '' as $$
  select r.id, r.rating, r.body, r.tags, r.reply, r.replied_at, r.created_at,
         coalesce(nullif(split_part(btrim(coalesce(p.display_name, '')), ' ', 1), ''), 'A client'),
         a.service_name, r.client_id = (select auth.uid())
  from public.reviews r
  join public.provider_profiles pp on pp.user_id = r.provider_id
  left join public.profiles p on p.id = r.client_id
  left join public.appointments a on a.id = r.appointment_id
  where r.provider_id = p_provider and r.hidden_at is null
    and (pp.is_public or r.provider_id = (select auth.uid()))
  order by r.created_at desc limit least(greatest(coalesce(p_limit, 20), 1), 100);
$$;

create function public.provider_ratings(p_providers uuid[])
returns table (provider_id uuid, average numeric, count int)
language sql stable security definer set search_path = '' as $$
  select r.provider_id, round(avg(r.rating)::numeric, 1), count(*)::int
  from public.reviews r join public.provider_profiles pp on pp.user_id = r.provider_id
  where r.provider_id = any (p_providers) and r.hidden_at is null and pp.is_public
  group by r.provider_id;
$$;

-- Completed visits in the last 90 days that the client can still review (or edit).
create function public.my_reviewable_visits()
returns table (appointment_id uuid, provider_id uuid, business_name text, service_name text, starts_at timestamptz, review_id uuid, rating smallint, body text, tags text[])
language sql stable security definer set search_path = '' as $$
  select a.id, a.provider_id, pp.business_name, a.service_name, a.starts_at, r.id, r.rating, r.body, r.tags
  from public.appointments a
  join public.provider_profiles pp on pp.user_id = a.provider_id
  left join public.reviews r on r.appointment_id = a.id
  where a.client_id = (select auth.uid()) and a.status = 'completed' and a.ends_at >= now() - interval '90 days'
  order by a.starts_at desc;
$$;

create function public.admin_hide_review(p_id uuid, p_hide boolean, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := (select auth.uid());
begin
  if not public.is_staff() then raise exception 'staff only' using errcode = '42501'; end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'reason required' using errcode = '22023'; end if;
  update public.reviews set hidden_at = case when p_hide then now() end,
    hidden_reason = case when p_hide then btrim(p_reason) end where id = p_id;
  if not found then raise exception 'no such review' using errcode = 'P0002'; end if;
  insert into public.admin_audit_logs (actor_id, action, target_table, target_id, reason)
    values (v_actor, case when p_hide then 'review.hide' else 'review.show' end, 'reviews', p_id::text, btrim(p_reason));
end $$;

create function public.admin_list_reviews(p_hidden boolean default null)
returns table (id uuid, created_at timestamptz, business_name text, reviewer text, rating smallint, body text, reply text, hidden_at timestamptz, hidden_reason text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_staff() then raise exception 'staff only' using errcode = '42501'; end if;
  return query select r.id, r.created_at, pp.business_name, p.display_name, r.rating, r.body, r.reply, r.hidden_at, r.hidden_reason
    from public.reviews r join public.provider_profiles pp on pp.user_id = r.provider_id
    left join public.profiles p on p.id = r.client_id
    where p_hidden is null or (r.hidden_at is not null) = p_hidden
    order by r.created_at desc limit 300;
end $$;

revoke execute on function public.submit_review(uuid, int, text, text[]), public.delete_my_review(uuid), public.reply_to_review(uuid, text),
  public.my_reviewable_visits(), public.admin_hide_review(uuid, boolean, text), public.admin_list_reviews(boolean),
  public.provider_reviews(uuid, int), public.provider_ratings(uuid[]) from public, anon;
grant execute on function public.submit_review(uuid, int, text, text[]), public.delete_my_review(uuid), public.reply_to_review(uuid, text),
  public.my_reviewable_visits(), public.admin_hide_review(uuid, boolean, text), public.admin_list_reviews(boolean) to authenticated;
grant execute on function public.provider_reviews(uuid, int), public.provider_ratings(uuid[]) to anon, authenticated;

-- ---------- Portfolio ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('portfolio', 'portfolio', true, 10485760, '{image/jpeg}')
on conflict (id) do nothing;

create table public.portfolio_items (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.provider_profiles (user_id) on delete cascade,
  storage_path text not null unique,
  caption text check (char_length(caption) <= 200),
  category public.record_section_key,
  -- The provider confirms the client agreed (or there is no client in the photo).
  consent_confirmed boolean not null check (consent_confirmed),
  created_at timestamptz not null default now(),
  check (storage_path = provider_id::text || '/' || id::text || '.jpg')
);
create index portfolio_items_provider_idx on public.portfolio_items (provider_id, created_at desc);
alter table public.portfolio_items enable row level security;
revoke all on public.portfolio_items from anon, authenticated;
create policy portfolio_select on public.portfolio_items for select to anon, authenticated
  using (provider_id = (select auth.uid())
         or exists (select 1 from public.provider_profiles pp where pp.user_id = provider_id and pp.is_public));
create policy portfolio_insert_own on public.portfolio_items for insert to authenticated
  with check (provider_id = (select auth.uid()) and public.has_app_role('provider'));
create policy portfolio_update_own on public.portfolio_items for update to authenticated
  using (provider_id = (select auth.uid())) with check (provider_id = (select auth.uid()));
create policy portfolio_delete_own on public.portfolio_items for delete to authenticated
  using (provider_id = (select auth.uid()));
grant select on public.portfolio_items to anon;
grant select, insert (id, provider_id, storage_path, caption, category, consent_confirmed), update (caption, category), delete
  on public.portfolio_items to authenticated;

create function public.portfolio_limit()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.portfolio_items where provider_id = new.provider_id) >= 30 then
    raise exception 'portfolio_full: you can show up to 30 photos. Remove one first.' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke execute on function public.portfolio_limit() from public, anon, authenticated;
create trigger portfolio_items_limit before insert on public.portfolio_items
  for each row execute function public.portfolio_limit();

-- Storage: a provider writes and deletes only in their own folder. Reads go through the
-- bucket's public URLs, so no select policy is needed for viewers.
create policy portfolio_owner_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'portfolio' and (storage.foldername(name))[1] = (select auth.uid())::text
              and public.has_app_role('provider'));
create policy portfolio_owner_delete on storage.objects for delete to authenticated
  using (bucket_id = 'portfolio' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy portfolio_owner_select on storage.objects for select to authenticated
  using (bucket_id = 'portfolio' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ---------- Export version 6: reviews written, reviews received and portfolio ----------
alter function public.export_my_data() rename to export_my_data_v5;
revoke execute on function public.export_my_data_v5() from public, anon, authenticated;
create function public.export_my_data()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  return public.export_my_data_v5() || jsonb_build_object(
    'version', 6,
    'reviews_written', coalesce((select jsonb_agg(jsonb_build_object('appointment_id', r.appointment_id, 'rating', r.rating, 'body', r.body, 'tags', r.tags, 'reply', r.reply, 'created_at', r.created_at) order by r.created_at)
      from public.reviews r where r.client_id = v_uid), '[]'::jsonb),
    'reviews_received', coalesce((select jsonb_agg(jsonb_build_object('appointment_id', r.appointment_id, 'rating', r.rating, 'body', r.body, 'reply', r.reply, 'hidden', r.hidden_at is not null, 'created_at', r.created_at) order by r.created_at)
      from public.reviews r where r.provider_id = v_uid), '[]'::jsonb),
    'portfolio', coalesce((select jsonb_agg(jsonb_build_object('path', i.storage_path, 'caption', i.caption, 'category', i.category, 'created_at', i.created_at) order by i.created_at)
      from public.portfolio_items i where i.provider_id = v_uid), '[]'::jsonb));
end $$;
revoke execute on function public.export_my_data() from public, anon;
grant execute on function public.export_my_data() to authenticated;

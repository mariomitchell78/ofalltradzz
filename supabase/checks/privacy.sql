-- Counts only, safe for a public log. Every number should be 0.
select
  (select count(*) from public.share_grants g join public.appointments a on a.id = g.appointment_id
    where g.revoked_at is null and a.status in ('cancelled', 'declined')) as open_shares_on_ended_visits,
  (select count(*) from (select 1 from public.share_grants where appointment_id is not null and revoked_at is null
    group by appointment_id having count(*) > 1) d) as visits_with_two_open_shares,
  (select count(*) from storage.objects where bucket_id = 'portfolio' and name like '%-before.jpg') as public_before_photos,
  (select count(*) from storage.objects o where o.bucket_id = 'portfolio' and o.created_at < now() - interval '1 hour'
    and not exists (select 1 from public.portfolio_items i where i.storage_path = o.name)) as public_photos_not_on_a_portfolio;

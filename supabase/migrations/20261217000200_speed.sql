-- Launch slice 4: speed.
--
-- 1. Index every foreign key column. Deleting an account sets these columns to
--    null or cascades, which scanned whole tables without an index, and several
--    are used in RLS checks and lookups (provider_clients.client_id,
--    record_entry_versions.client_id, appointments.provider_client_id).
-- 2. provider_client_stats(): lifetime visit counts per client, so the app can
--    load only recent appointments and still show correct totals.

create index if not exists user_roles_granted_by_idx on public.user_roles (granted_by);
create index if not exists provider_profiles_verified_by_idx on public.provider_profiles (verified_by);
create index if not exists platform_settings_updated_by_idx on public.platform_settings (updated_by);
create index if not exists feature_flags_updated_by_idx on public.feature_flags (updated_by);
create index if not exists record_entries_author_id_idx on public.record_entries (author_id);
create index if not exists record_entry_versions_author_id_idx on public.record_entry_versions (author_id);
create index if not exists record_entry_versions_client_id_idx on public.record_entry_versions (client_id);
create index if not exists share_codes_grant_id_idx on public.share_codes (grant_id);
create index if not exists share_codes_used_by_idx on public.share_codes (used_by);
create index if not exists access_logs_provider_id_idx on public.access_logs (provider_id);
create index if not exists progress_photos_client_id_idx on public.progress_photos (client_id);
create index if not exists provider_clients_client_id_idx on public.provider_clients (client_id);
create index if not exists invites_accepted_by_idx on public.invites (accepted_by);
create index if not exists invites_provider_client_id_idx on public.invites (provider_client_id);
create index if not exists user_blocks_blocked_id_idx on public.user_blocks (blocked_id);
create index if not exists appointments_cancelled_by_idx on public.appointments (cancelled_by);
create index if not exists appointments_created_by_idx on public.appointments (created_by);
create index if not exists appointments_provider_client_id_idx on public.appointments (provider_client_id);
create index if not exists appointments_service_id_idx on public.appointments (service_id);
create index if not exists appointment_status_history_changed_by_idx on public.appointment_status_history (changed_by);
create index if not exists conversations_provider_id_idx on public.conversations (provider_id);
create index if not exists messages_appointment_id_idx on public.messages (appointment_id);
create index if not exists conversation_reads_user_id_idx on public.conversation_reads (user_id);
create index if not exists reports_conversation_id_idx on public.reports (conversation_id);
create index if not exists reports_handled_by_idx on public.reports (handled_by);
create index if not exists reports_message_id_idx on public.reports (message_id);
create index if not exists reports_reported_id_idx on public.reports (reported_id);
create index if not exists reports_reporter_id_idx on public.reports (reporter_id);
create index if not exists products_created_by_idx on public.products (created_by);
create index if not exists formulas_appointment_id_idx on public.formulas (appointment_id);
create index if not exists formulas_provider_id_idx on public.formulas (provider_id);
create index if not exists waitlist_service_id_idx on public.waitlist (service_id);
create index if not exists revenue_entries_appointment_id_idx on public.revenue_entries (appointment_id);
create index if not exists plan_grants_granted_by_idx on public.plan_grants (granted_by);
create index if not exists notification_outbox_user_id_idx on public.notification_outbox (user_id);
create index if not exists account_suspensions_suspended_by_idx on public.account_suspensions (suspended_by);
create index if not exists feedback_user_id_idx on public.feedback (user_id);
create index if not exists license_submissions_reviewed_by_idx on public.license_submissions (reviewed_by);
create index if not exists before_after_requests_appointment_id_idx on public.before_after_requests (appointment_id);
create index if not exists rebook_campaigns_service_id_idx on public.rebook_campaigns (service_id);
create index if not exists rebook_campaign_sends_client_id_idx on public.rebook_campaign_sends (client_id);

-- One row per client of the calling provider. client_key matches the app's
-- key: provider_client_id, else client_id, else the appointment id.
create or replace function public.provider_client_stats()
returns table (client_key text, visits int, no_shows int, first_at timestamptz, last_completed_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(a.provider_client_id::text, a.client_id::text, a.id::text) as client_key,
         (count(*) filter (where a.status = 'completed'))::int,
         (count(*) filter (where a.status = 'no_show'))::int,
         min(a.starts_at) filter (where a.status in ('pending', 'confirmed', 'completed', 'no_show')),
         max(a.starts_at) filter (where a.status = 'completed')
  from public.appointments a
  where a.provider_id = (select auth.uid())
  group by 1;
$$;
revoke all on function public.provider_client_stats() from public, anon;
grant execute on function public.provider_client_stats() to authenticated;

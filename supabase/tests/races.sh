#!/usr/bin/env bash
# Two people acting at the same moment, with real connections. pgTAP runs in one transaction, so
# it cannot show these. Called by run-local.sh: races.sh <psql command and connection options...>
set -euo pipefail
PSQL=("$@" -X -q -A -t -v ON_ERROR_STOP=1)
sql() { "${PSQL[@]}" -c "$1"; }
as() { echo "set role authenticated; set request.jwt.claims = '{\"sub\":\"$1\",\"role\":\"authenticated\",\"aal\":\"aal2\"}';"; }
PRO=aaaaaaaa-0000-4000-8000-000000000001 ANA=aaaaaaaa-0000-4000-8000-000000000002
failed=0
check() { if [ "$2" = "$3" ]; then echo "ok   $1"; else echo "FAIL $1: expected $3, got $2"; failed=1; fi; }
visit() { sql "insert into public.appointments (provider_id, client_id, client_name, service_name, starts_at, ends_at, blocked_until, status)
  select '$PRO', '$ANA', 'Ana', 'Retwist', t, t + interval '1 hour', t + interval '1 hour', 'confirmed'
  from (select now() + interval '3 days' + (select count(*) from public.appointments) * interval '2 hours' as t) x returning id"; }
open_shares() { sql "select count(*) from public.share_grants where appointment_id = '$1' and revoked_at is null"; }

sql "insert into auth.users (id, email) values ('$PRO', 'race-pro@example.test'), ('$ANA', 'race-ana@example.test');
  insert into public.user_roles (user_id, role) values ('$PRO', 'provider');
  insert into public.provider_profiles (user_id, is_public) values ('$PRO', true);
  $(as $ANA) select public.select_role('client');" >/dev/null

# The share is made first and is still being saved when the cancel arrives.
v=$(visit)
sql "begin; $(as $ANA) select public.share_record_for_booking('$v', '{hair}'); select pg_sleep(1); commit;" >/dev/null & sleep 0.4
sql "$(as $PRO) select public.cancel_booking('$v');" >/dev/null; wait
check "cancelling while a share is being saved leaves no access" "$(open_shares "$v")" 0

# The cancel comes first and is still being saved when the share arrives.
v=$(visit)
sql "begin; $(as $PRO) select public.cancel_booking('$v'); select pg_sleep(1); commit;" >/dev/null & sleep 0.4
sql "$(as $ANA) select public.share_record_for_booking('$v', '{hair}');" >/dev/null 2>&1 && r=shared || r=refused; wait
check "sharing while the visit is being cancelled is refused" "$r $(open_shares "$v")" "refused 0"

# Eight taps at once on "Share", ten times over.
extra=0
for _ in $(seq 10); do
  v=$(visit)
  for _ in $(seq 8); do sql "$(as $ANA) select public.share_record_for_booking('$v', '{hair}');" >/dev/null & done; wait
  [ "$(open_shares "$v")" = 1 ] || extra=$((extra + 1))
done
check "eight taps on Share make one share (10 visits)" "$extra" 0

# Share and cancel together with nothing forcing the order.
left=0
for _ in $(seq 25); do
  v=$(visit)
  sql "$(as $ANA) select public.share_record_for_booking('$v', '{hair}');" >/dev/null 2>&1 & a=$!
  sql "$(as $PRO) select public.cancel_booking('$v');" >/dev/null & b=$!
  wait $a || true; wait $b
  left=$((left + $(open_shares "$v")))
done
check "share and cancel at once leave no access (25 visits)" "$left" 0

# The client withdraws while the provider is putting the pair on the portfolio, in both orders.
pair() { sql "with r as (insert into public.before_after_requests (provider_id, client_id, before_path, after_path, status)
  values ('$PRO', '$ANA', '$PRO/' || gen_random_uuid() || '.jpg', '$PRO/' || gen_random_uuid() || '.jpg', 'approved') returning id) select id from r"; }
publish() { echo "$(as $PRO) insert into public.portfolio_items (provider_id, storage_path, before_path, request_id, consent_confirmed) select provider_id, after_path, before_path, id, true from public.before_after_requests where id = '$1';"; }
r1=$(pair)
sql "begin; $(as $ANA) select public.decide_before_after('$r1', false); select pg_sleep(1); commit;" >/dev/null & sleep 0.4
sql "$(publish "$r1")" >/dev/null 2>&1 && r=published || r=refused; wait
check "publishing while the client withdraws is refused" "$r $(sql "select count(*) from public.portfolio_items where request_id = '$r1'")" "refused 0"
r2=$(pair)
sql "begin; $(publish "$r2") select pg_sleep(1); commit;" >/dev/null & sleep 0.4
sql "$(as $ANA) select public.decide_before_after('$r2', false);" >/dev/null; wait
check "withdrawing while the provider publishes takes it down" "$(sql "select count(*) from public.portfolio_items where request_id = '$r2'")" 0

# Twelve people after the same time.
v=$(sql "insert into public.services (provider_id, name, duration_minutes) values ('$PRO', 'Fade', 60) returning id")
sql "insert into public.availability_rules (provider_id, weekday, start_time, end_time) select '$PRO', d, '09:00', '17:00' from generate_series(0, 6) d"
sql "insert into auth.users (id, email) select ('bbbbbbbb-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, 'race-' || n || '@example.test' from generate_series(1, 12) n;
  insert into public.client_profiles (user_id) select id from auth.users where email ~ '^race-[0-9]';
  insert into public.user_roles (user_id, role) select id, 'client' from auth.users where email ~ '^race-[0-9]'"
slot=$(sql "select min(starts_at) from public.bookable_slots('$v', current_date + 30, 1)")
for n in $(seq 12); do sql "$(as "bbbbbbbb-0000-4000-8000-$(printf %012d "$n")") select public.request_booking('$v', '$slot');" >/dev/null 2>&1 & done; wait
check "twelve requests for one time make one booking" "$(sql "select count(*) from public.appointments where service_id = '$v' and starts_at = '$slot'")" 1

# Six runs of the push sender at once: every alert goes to exactly one of them.
sql "delete from public.notification_outbox; insert into public.notification_outbox (user_id, kind, title, body) select '$ANA', 'waitlist', 'n' || n, 'x' from generate_series(1, 200) n"
claimed=$(for _ in $(seq 6); do sql "select id from public.claim_notifications(60)" & done; wait)
check "six senders at once take each alert once" "$(echo "$claimed" | wc -l) $(echo "$claimed" | sort -u | wc -l)" "200 200"

# A client deletes their account while a booking for them is being saved.
sql "begin; $(as $ANA) select public.request_booking('$v', (select max(starts_at) from public.bookable_slots('$v', current_date + 20, 1))); select pg_sleep(1); commit;" >/dev/null & sleep 0.4
sql "select public.prepare_account_deletion('$ANA'); delete from auth.users where id = '$ANA'" >/dev/null; wait
check "deleting an account during a booking leaves no visit holding a time" "$(sql "select count(*) from public.appointments where provider_id = '$PRO' and client_name in ('Ana', 'race-ana', 'Deleted client') and status in ('pending', 'confirmed') and starts_at > now()")" 0

exit $failed

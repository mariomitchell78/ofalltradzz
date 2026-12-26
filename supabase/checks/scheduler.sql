-- Counts only, safe for a public log. Which scheduled jobs ran in the last day, what the two
-- functions they call answered (kept for a few hours), and what is stuck, which should be 0.
select 'job ' || j.jobname as what,
  count(r.runid) filter (where r.status = 'succeeded') as ok, count(r.runid) filter (where r.status = 'failed') as failed
from cron.job j left join cron.job_run_details r on r.jobid = j.jobid and r.start_time > now() - interval '1 day'
where j.jobname like 'oft-%' group by j.jobname
union all
select 'function calls answered', count(*) filter (where status_code = 200), count(*) filter (where status_code is distinct from 200) from net._http_response
union all
select 'alerts waiting over 10 minutes', 0, count(*) from public.notification_outbox where sent_at is null and skipped is null and created_at < now() - interval '10 minutes' and next_attempt_at < now() - interval '10 minutes'
order by what;

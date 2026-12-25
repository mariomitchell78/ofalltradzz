#!/usr/bin/env bash
# Runs the pgTAP suite against a throwaway local PostgreSQL with the Supabase stub.
# Requires PostgreSQL 15+ server binaries and pgTAP (postgresql-XX-pgtap, pg_prove).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1)}"
WORK="$(mktemp -d)"
PORT="${PGPORT_TEST:-55432}"
cleanup() { "$PGBIN/pg_ctl" -D "$WORK/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$WORK"; }
trap cleanup EXIT

RUN_AS=()
if [ "$(id -u)" = "0" ]; then
  # initdb refuses to run as root; use the postgres OS user.
  chown -R postgres "$WORK"; RUN_AS=(runuser -u postgres --)
fi
"${RUN_AS[@]}" "$PGBIN/initdb" -D "$WORK/data" -U postgres -A trust >/dev/null
"${RUN_AS[@]}" "$PGBIN/pg_ctl" -D "$WORK/data" -o "-p $PORT -k $WORK -c listen_addresses=''" -l "$WORK/log" -w start >/dev/null

PSQL=(psql -X -q -v ON_ERROR_STOP=1 -h "$WORK" -p "$PORT" -U postgres)
"${PSQL[@]}" -c 'create database app'
"${PSQL[@]}" -d app -c 'alter database app set search_path = "$user", public, extensions'
"${PSQL[@]}" -d app -f "$ROOT/local/supabase_stub.sql"
"${PSQL[@]}" -d app -c "create extension pgtap schema extensions"
for f in "$ROOT"/migrations/*.sql; do
  echo "migrate: $(basename "$f")"
  "${PSQL[@]}" -d app -f "$f"
done
pg_prove -h "$WORK" -p "$PORT" -U postgres -d app ${TESTS:-"$ROOT"/tests/*.test.sql}
# Two connections at once. Last, because these rows are really saved.
[ -n "${TESTS:-}" ] || bash "$ROOT/tests/races.sh" psql -h "$WORK" -p "$PORT" -U postgres -d app

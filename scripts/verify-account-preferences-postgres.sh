#!/usr/bin/env bash
# Real PostgreSQL migration/role proof; never connects to a hosted database.
set -euo pipefail
umask 077
test "$(id -u)" != 0
bindir="$(pg_config --bindir)"
for cmd in initdb pg_ctl psql; do test -x "$bindir/$cmd"; done
root="$(mktemp -d /tmp/tw-schema-proof.XXXXXXXX)"
mkdir "$root/socket"
cleanup() {
  if test -f "$root/data/postmaster.pid"; then
    "$bindir/pg_ctl" -D "$root/data" -m fast -w stop
  fi
}
trap cleanup EXIT
"$bindir/initdb" -D "$root/data" --auth=trust --no-locale --encoding=UTF8 >/dev/null
"$bindir/pg_ctl" -D "$root/data" -l "$root/postgres.log" -o "-c listen_addresses='' -c unix_socket_directories='$root/socket' -c unix_socket_permissions=0700 -p 54329" -w start
env -u PGSERVICE -u PGSERVICEFILE -u PGPASSWORD -u PGOPTIONS "$bindir/psql" -X -h "$root/socket" -p 54329 -U "$(id -un)" -d postgres -v ON_ERROR_STOP=1 -f test/tw-account-preferences-postgres.sql
echo "Isolated PostgreSQL account migration and role assertions passed; no hosted database was contacted."

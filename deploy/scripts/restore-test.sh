#!/usr/bin/env bash
# Tested restore of an encrypted backup (plan 01-10, D-12).
#
# Decrypts an encrypted dump (default: the newest bh-*.dump.gpg in BACKUP_DIR) with the backup key,
# restores it into a scratch database inside the postgres container and prints
# `RESTORE OK tables=<n>` only when every public table's row count equals the source database's.
# A tampered file or a wrong key makes gpg fail; the script then prints DECRYPT FAILED and exits 1
# before anything is restored. The scratch database and every temporary file are removed on exit.
#
# Run while the application is idle, so row counts cannot move between the dump and the comparison.
#
# Settings: BACKUP_KEY_FILE, BACKUP_DIR, COMPOSE_FILE, ENV_FILE as in backup.sh.
#   bash deploy/scripts/restore-test.sh [path/to/bh-<timestamp>.dump.gpg]
set -euo pipefail
umask 077

SCRIPT_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
REPO_ROOT=$(cd "$SCRIPT_DIR/../.." && pwd)
COMPOSE_FILE=${COMPOSE_FILE:-$REPO_ROOT/deploy/docker-compose.yml}
ENV_FILE=${ENV_FILE:-$REPO_ROOT/deploy/.env}
BACKUP_DIR=${BACKUP_DIR:-$REPO_ROOT/deploy/backups}
BACKUP_KEY_FILE=${BACKUP_KEY_FILE:-$HOME/.config/businesshelper/backup.key}

# ---- key guard: runs before any Docker call --------------------------------------------------
key_path=$(realpath -m -- "$BACKUP_KEY_FILE")
repo_path=$(realpath -m -- "$REPO_ROOT")
backup_path=$(realpath -m -- "$BACKUP_DIR")
inside() { case "$1/" in "$2"/*) return 0 ;; *) return 1 ;; esac; }
if inside "$key_path" "$repo_path" || inside "$key_path" "$backup_path"; then
  echo "backup key must live outside the repository and the backup directory" >&2
  exit 1
fi
if [ ! -f "$key_path" ] || [ "$(wc -c <"$key_path" | tr -d '[:space:]')" -lt 32 ]; then
  echo "backup key file missing or shorter than 32 characters; create it as described in deploy/README.md" >&2
  exit 1
fi

# ---- which dump ------------------------------------------------------------------------------
dump=${1:-}
if [ -z "$dump" ]; then
  shopt -s nullglob
  candidates=("$BACKUP_DIR"/bh-*.dump.gpg)
  shopt -u nullglob
  if [ "${#candidates[@]}" -eq 0 ]; then
    echo "no bh-*.dump.gpg file in $BACKUP_DIR; run deploy/scripts/backup.sh first" >&2
    exit 1
  fi
  # File names embed a UTC timestamp, so the glob's lexical order is chronological.
  dump=${candidates[${#candidates[@]}-1]}
fi
case "$dump" in
  *.dump.gpg) ;;
  *) echo "argument must be an encrypted dump ending in .dump.gpg: $dump" >&2; exit 1 ;;
esac
if [ ! -f "$dump" ]; then
  echo "encrypted dump not found: $dump" >&2
  exit 1
fi

# ---- setup -----------------------------------------------------------------------------------
compose=(docker compose -f "$COMPOSE_FILE")
if [ -f "$ENV_FILE" ]; then compose+=(--env-file "$ENV_FILE"); fi

GNUPGHOME=$(mktemp -d)
export GNUPGHOME
gpg_common=(--batch --quiet --no-symkey-cache --pinentry-mode loopback --passphrase-file "$key_path")

ts=$(date -u +%Y%m%dT%H%M%SZ)
scratch_db="restore_check_$ts"
container_file="/tmp/restore_check_$ts.dump"
db_created=false

pg() { "${compose[@]}" exec -T postgres sh -c "$1"; }

cleanup() {
  if [ "$db_created" = true ]; then
    pg "dropdb --if-exists -U \"\$POSTGRES_USER\" $scratch_db" </dev/null >/dev/null 2>&1 || true
  fi
  pg "rm -f $container_file" </dev/null >/dev/null 2>&1 || true
  gpgconf --kill gpg-agent >/dev/null 2>&1 || true
  rm -rf -- "$GNUPGHOME"
}
trap cleanup EXIT

# ---- 1. decrypt into the container (pg_restore needs a seekable file) ------------------------
# gpg exits non-zero for a wrong key or a modified file (integrity check); pipefail propagates it,
# so nothing below runs. The plaintext only ever exists as a pipe and as a umask-077 file in /tmp
# of the postgres container, which the trap deletes.
if ! gpg "${gpg_common[@]}" --decrypt "$dump" | pg "umask 077; cat > $container_file"; then
  echo "DECRYPT FAILED: wrong backup key, damaged or tampered file (nothing was restored)" >&2
  exit 1
fi

# ---- 2. restore into a scratch database ------------------------------------------------------
pg "createdb -U \"\$POSTGRES_USER\" $scratch_db" </dev/null
db_created=true
pg "pg_restore --no-owner --exit-on-error -U \"\$POSTGRES_USER\" -d $scratch_db $container_file" </dev/null

# ---- 3. compare per-table row counts: source vs scratch --------------------------------------
# One query per database lists "<table>|<count>" for every table of the public schema. The count
# comes from query_to_xml so the table list itself drives the statements.
counts_sql="select tablename || '|' || (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from public.%I', tablename), false, true, '')))[1]::text from pg_tables where schemaname = 'public' order by tablename;"
source_counts=$(printf '%s\n' "$counts_sql" | pg 'psql -X -q -A -t -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"')
restored_counts=$(printf '%s\n' "$counts_sql" | pg "psql -X -q -A -t -v ON_ERROR_STOP=1 -U \"\$POSTGRES_USER\" -d $scratch_db")

# Git Bash may add carriage returns to docker.exe output; normalise before comparing.
source_counts=$(printf '%s\n' "$source_counts" | tr -d '\r' | sed '/^$/d')
restored_counts=$(printf '%s\n' "$restored_counts" | tr -d '\r' | sed '/^$/d')

tables=0
if [ -n "$source_counts" ]; then tables=$(printf '%s\n' "$source_counts" | wc -l | tr -d '[:space:]'); fi
if [ "$tables" -eq 0 ]; then
  echo "RESTORE FAILED: the source database has no public tables to compare" >&2
  exit 1
fi

if [ "$source_counts" != "$restored_counts" ]; then
  echo "RESTORE FAILED: row counts differ (< source, > restored):" >&2
  diff <(printf '%s\n' "$source_counts") <(printf '%s\n' "$restored_counts") >&2 || true
  exit 1
fi

echo "RESTORE OK tables=$tables"

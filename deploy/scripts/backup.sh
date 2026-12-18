#!/usr/bin/env bash
# Encrypted PostgreSQL backup (plan 01-10, D-12; encryption per the owner decision of 2026-12-15).
#
# pg_dump (custom format) runs inside the postgres container and is piped straight into
# `gpg --symmetric` (AES-256 with an integrity check), so no plaintext dump is ever written to the
# host. The output is deploy/backups/bh-<UTC timestamp>.dump.gpg, owner-only (umask 077).
#
# Settings (shell variables, deliberately not part of deploy/.env):
#   BACKUP_KEY_FILE  passphrase file, default ~/.config/businesshelper/backup.key. It must live
#                    OUTSIDE the repository and the backup directory (CLAUDE.md: keep the key apart
#                    from the backups). The script never creates a key and never falls back to an
#                    unencrypted dump.
#   BACKUP_DIR       default deploy/backups (git-ignored)
#   COMPOSE_FILE     default deploy/docker-compose.yml
#   ENV_FILE         default deploy/.env (used for compose variable substitution when it exists)
#   COMPOSE_PROJECT_NAME is honoured by docker compose itself.
#
# Run from anywhere:  bash deploy/scripts/backup.sh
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

# ---- setup -----------------------------------------------------------------------------------
mkdir -p -- "$BACKUP_DIR"
chmod 700 -- "$BACKUP_DIR" 2>/dev/null || true

compose=(docker compose -f "$COMPOSE_FILE")
if [ -f "$ENV_FILE" ]; then compose+=(--env-file "$ENV_FILE"); fi

# gpg runs in a throwaway home so its agent never touches the user's keyring or caches the
# passphrase; the passphrase comes from the key file only (never argv, environment or output).
GNUPGHOME=$(mktemp -d)
export GNUPGHOME
gpg_common=(--batch --quiet --no-symkey-cache --pinentry-mode loopback --passphrase-file "$key_path")

ts=$(date -u +%Y%m%dT%H%M%SZ)
final="$BACKUP_DIR/bh-$ts.dump.gpg"
partial="$final.partial"
check_file="/tmp/bh_backup_check_$ts.dump"

cleanup() {
  rm -f -- "$partial"
  # Remove the verification copy inside the container (the path stays inside the sh -c string so
  # Git Bash's path conversion never rewrites it).
  "${compose[@]}" exec -T postgres sh -c "rm -f $check_file" </dev/null >/dev/null 2>&1 || true
  gpgconf --kill gpg-agent >/dev/null 2>&1 || true
  rm -rf -- "$GNUPGHOME"
}
trap cleanup EXIT

# ---- dump straight into encryption -----------------------------------------------------------
# pg_dump -Fc already compresses, so gpg does not compress again. pipefail makes a failure of
# pg_dump, docker or gpg fail the script; the trap then deletes the partial file.
"${compose[@]}" exec -T postgres sh -c 'exec pg_dump -Fc -U "$POSTGRES_USER" -d "$POSTGRES_DB"' </dev/null \
  | gpg "${gpg_common[@]}" --symmetric --cipher-algo AES256 --compress-algo none \
      --s2k-mode 3 --s2k-digest-algo SHA512 --s2k-count 65011712 --output "$partial"

# ---- verify before the file is allowed to look complete --------------------------------------
if [ ! -s "$partial" ]; then
  echo "backup failed: encrypted file is empty" >&2
  exit 1
fi
# The pg_dump custom format starts with the ASCII magic PGDMP; an encrypted file never does.
magic=$(head -c 5 -- "$partial" | od -An -tx1 | tr -d '[:space:]')
if [ "$magic" = "5047444d50" ]; then
  echo "backup failed: file starts with the plaintext PGDMP magic, refusing to keep it" >&2
  exit 1
fi
# Decrypt the whole file (gpg checks the integrity of the full stream) and let pg_restore read the
# resulting archive's table of contents. pg_restore needs a seekable archive, so the plaintext goes
# to a umask-077 file inside the container for the check and is deleted by the trap.
gpg "${gpg_common[@]}" --decrypt "$partial" \
  | "${compose[@]}" exec -T postgres sh -c "umask 077; cat > $check_file && pg_restore --list $check_file >/dev/null"

mv -- "$partial" "$final"
chmod 600 -- "$final"
echo "$final"

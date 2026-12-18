#!/usr/bin/env bash
# End-to-end smoke of the deploy stack (plan 01-10, D-11 and D-12). Needs Docker, Node and gpg.
#
#   bash deploy/scripts/smoke-compose.sh
#
# It builds and starts its own stack (compose project bh-smoke, ports 8080/8443, throwaway secrets,
# throwaway backup key in a temporary directory outside the repository), proves
#   * GET /health through Caddy over HTTPS returns 200,
#   * the owner seeded inside the api container can log in through Caddy and read /v1/company,
#   * backup.sh leaves exactly one encrypted .dump.gpg (no plaintext, no .partial),
#   * a tampered copy and a wrong key are both refused by restore-test.sh,
#   * the real file decrypts and restores with matching row counts,
# then tears everything down. deploy/smoke-result.log (git-ignored) is written only after every
# step succeeded; the first step deletes the previous one, so a failed run leaves no passing record.
set -euo pipefail
umask 077

SCRIPT_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
REPO_ROOT=$(cd "$SCRIPT_DIR/../.." && pwd)
RESULT_LOG="$REPO_ROOT/deploy/smoke-result.log"
rm -f -- "$RESULT_LOG"

PROJECT=bh-smoke
HTTP_PORT_SMOKE=8080
HTTPS_PORT_SMOKE=8443
BASE_URL="https://localhost:$HTTPS_PORT_SMOKE"
export COMPOSE_FILE="$REPO_ROOT/deploy/docker-compose.yml"
export ENV_FILE="$REPO_ROOT/deploy/.env.smoke"
export COMPOSE_PROJECT_NAME="$PROJECT"

for tool in docker node gpg od dd; do
  command -v "$tool" >/dev/null 2>&1 || { echo "smoke needs '$tool' on PATH" >&2; exit 1; }
done

compose=(docker compose -p "$PROJECT" -f "$COMPOSE_FILE" --env-file "$ENV_FILE")

WORK_DIR=""
cleanup() {
  # Always tear the stack down (containers and volumes), then delete every secret file.
  if [ -f "$ENV_FILE" ]; then
    "${compose[@]}" down -v --remove-orphans >/dev/null 2>&1 || true
  fi
  rm -f -- "$ENV_FILE"
  if [ -n "$WORK_DIR" ]; then rm -rf -- "$WORK_DIR"; fi
}
trap cleanup EXIT

rand() { node -e "process.stdout.write(require('node:crypto').randomBytes($1).toString('$2'))"; }

# ---- throwaway secrets, outside the repository except the git-ignored env file ----------------
OWNER_EMAIL="owner-smoke@example.test"
OWNER_PASSWORD=$(rand 18 base64url)
OWNER_COMPANY_NAME="Smoke PFA"
cat >"$ENV_FILE" <<ENV
POSTGRES_DB=businesshelper
POSTGRES_USER=businesshelper
POSTGRES_PASSWORD=$(rand 24 hex)
JWT_SECRET=$(rand 48 base64)
DATA_ENCRYPTION_KEY=$(rand 32 base64)
SITE_ADDRESS=localhost
HTTP_PORT=$HTTP_PORT_SMOKE
HTTPS_PORT=$HTTPS_PORT_SMOKE
ENV

WORK_DIR=$(mktemp -d)
KEY_DIR="$WORK_DIR/key"
export BACKUP_DIR="$WORK_DIR/backups"
TAMPER_DIR="$WORK_DIR/tampered"
mkdir -p "$KEY_DIR" "$BACKUP_DIR" "$TAMPER_DIR"
export BACKUP_KEY_FILE="$KEY_DIR/backup.key"
rand 48 base64 >"$BACKUP_KEY_FILE"
WRONG_KEY_FILE="$KEY_DIR/wrong.key"
rand 48 base64 >"$WRONG_KEY_FILE"

# ---- tiny HTTPS client: Caddy's local CA is not trusted by Node, so verification is off here only ----
# Secrets travel in the environment of the helper, never on a command line.
http() { # METHOD PATH [TOKEN] ; JSON body (if any) in BH_BODY ; prints "<status>" then the body
  BH_METHOD="$1" BH_URL="$BASE_URL$2" BH_TOKEN="${3:-}" NODE_TLS_REJECT_UNAUTHORIZED=0 \
    node --no-warnings -e '
      const headers = {};
      if (process.env.BH_BODY) headers["content-type"] = "application/json";
      if (process.env.BH_TOKEN) headers.authorization = "Bearer " + process.env.BH_TOKEN;
      fetch(process.env.BH_URL, { method: process.env.BH_METHOD, headers, body: process.env.BH_BODY || undefined })
        .then(async (r) => { console.log(r.status); console.log(await r.text()); })
        .catch((e) => { console.log(0); console.log(String(e && e.cause ? e.cause.code || e.cause : e)); });
    '
}

step() { echo; echo "== $*"; }

# ---- 1. stack up ------------------------------------------------------------------------------
step "docker compose up (project $PROJECT)"
# A previous interrupted smoke run may have left its stack behind; start from nothing.
"${compose[@]}" down -v --remove-orphans >/dev/null 2>&1 || true
start=$SECONDS
"${compose[@]}" up -d --build --wait --wait-timeout 300
"${compose[@]}" images
services=$("${compose[@]}" ps --services | tr -d '\r' | sort | tr '\n' ' ')
if [ "$services" != "api caddy postgres " ]; then
  echo "expected exactly the services api, caddy and postgres, got: $services" >&2
  exit 1
fi

step "GET /health through Caddy (HTTPS)"
status=0
for _ in $(seq 1 60); do
  status=$(http GET /health | sed -n 1p | tr -d '\r')
  if [ "$status" = "200" ]; then break; fi
  sleep 1
done
if [ "$status" != "200" ]; then echo "health check did not return 200 (last status: $status)" >&2; exit 1; fi
time_to_healthy=$((SECONDS - start))
echo "healthy after ${time_to_healthy}s"

# ---- 2. seed the owner inside the api container, log in through Caddy -------------------------
step "seed owner and log in through Caddy"
# The values reach the container through stdin, so the password is on no command line.
printf '%s\n%s\n%s\n' "$OWNER_EMAIL" "$OWNER_PASSWORD" "$OWNER_COMPANY_NAME" \
  | "${compose[@]}" exec -T api sh -c 'IFS= read -r OWNER_EMAIL && IFS= read -r OWNER_PASSWORD && IFS= read -r OWNER_COMPANY_NAME && export OWNER_EMAIL OWNER_PASSWORD OWNER_COMPANY_NAME && exec node --import tsx src/cli/seed-owner.ts'

BH_BODY=$(E="$OWNER_EMAIL" P="$OWNER_PASSWORD" node -e 'process.stdout.write(JSON.stringify({ email: process.env.E, password: process.env.P }))') \
  http POST /v1/auth/login >"$WORK_DIR/login.out"
login_status=$(head -n 1 "$WORK_DIR/login.out" | tr -d '\r')
if [ "$login_status" != "200" ]; then echo "login through Caddy returned $login_status" >&2; exit 1; fi
token=$(tail -n +2 "$WORK_DIR/login.out" | node -e 'let s="";process.stdin.on("data",(d)=>s+=d).on("end",()=>process.stdout.write(JSON.parse(s).accessToken))')
company_status=$(http GET /v1/company "$token" | sed -n 1p | tr -d '\r')
if [ "$company_status" != "200" ]; then echo "GET /v1/company returned $company_status" >&2; exit 1; fi
echo "login 200, GET /v1/company 200"

# ---- 3. encrypted backup ----------------------------------------------------------------------
step "backup.sh"
bash "$SCRIPT_DIR/backup.sh"
shopt -s nullglob
encrypted=("$BACKUP_DIR"/bh-*.dump.gpg)
plain=("$BACKUP_DIR"/*.dump)
partial=("$BACKUP_DIR"/*.partial)
shopt -u nullglob
if [ "${#encrypted[@]}" -ne 1 ] || [ "${#plain[@]}" -ne 0 ] || [ "${#partial[@]}" -ne 0 ]; then
  echo "backup directory must hold exactly one .dump.gpg and no .dump or .partial file" >&2
  ls -la "$BACKUP_DIR" >&2
  exit 1
fi
enc_file="${encrypted[0]}"
magic=$(head -c 5 -- "$enc_file" | od -An -tx1 | tr -d '[:space:]')
if [ "$magic" = "5047444d50" ]; then echo "backup starts with the plaintext PGDMP magic" >&2; exit 1; fi
echo "ENCRYPTED OK"

# ---- 4. a tampered file and a wrong key must both be refused ----------------------------------
step "tampered backup and wrong key are rejected"
tampered="$TAMPER_DIR/bh-tampered.dump.gpg"
cp -- "$enc_file" "$tampered"
size=$(wc -c <"$tampered" | tr -d '[:space:]')
offset=$((size / 2))
byte=$(od -An -tu1 -j "$offset" -N1 "$tampered" | tr -d '[:space:]')
flipped=$((255 - byte))
octal=$(printf '%03o' "$flipped")
printf "\\$octal" | dd of="$tampered" bs=1 seek="$offset" conv=notrunc 2>/dev/null
if cmp -s -- "$enc_file" "$tampered"; then echo "tamper step did not change the file" >&2; exit 1; fi

set +e
tamper_out=$(bash "$SCRIPT_DIR/restore-test.sh" "$tampered" 2>&1)
tamper_rc=$?
wrong_out=$(BACKUP_KEY_FILE="$WRONG_KEY_FILE" bash "$SCRIPT_DIR/restore-test.sh" "$enc_file" 2>&1)
wrong_rc=$?
set -e
if [ "$tamper_rc" -eq 0 ] || grep -q 'RESTORE OK' <<<"$tamper_out" || ! grep -q 'DECRYPT FAILED' <<<"$tamper_out"; then
  echo "tampered backup was NOT rejected" >&2; exit 1
fi
if [ "$wrong_rc" -eq 0 ] || grep -q 'RESTORE OK' <<<"$wrong_out" || ! grep -q 'DECRYPT FAILED' <<<"$wrong_out"; then
  echo "backup with the wrong key was NOT rejected" >&2; exit 1
fi
echo "TAMPER REJECTED"

# ---- 5. the real file restores with matching row counts ---------------------------------------
step "restore-test.sh with the right key"
restore_out=$(bash "$SCRIPT_DIR/restore-test.sh" "$enc_file")
echo "$restore_out"
restore_line=$(grep -E '^RESTORE OK tables=[0-9]+$' <<<"$restore_out" | tr -d '\r' | tail -n 1 || true)
if [ -z "$restore_line" ]; then echo "restore did not report RESTORE OK" >&2; exit 1; fi

echo "SMOKE OK"
{
  echo "SMOKE OK"
  echo "ENCRYPTED OK"
  echo "TAMPER REJECTED"
  echo "$restore_line"
  echo "finished_at=$(date -u +%Y-%m-%dT%H:%M:%SZ)"
} >"$RESULT_LOG"

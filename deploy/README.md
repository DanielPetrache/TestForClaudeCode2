# Deploy: Docker Compose stack, encrypted backup and tested restore

This directory holds the deploy skeleton (D-11) and the backup/restore tooling (D-12). The same
`docker-compose.yml` runs on this machine and on the VPS.

| Service    | Image / build                          | Reachable from        |
| ---------- | -------------------------------------- | --------------------- |
| `caddy`    | `caddy:2`                              | host ports 80 and 443 |
| `api`      | built from `deploy/Dockerfile` (Node 24, runs as the non-root `node` user) | compose network only |
| `postgres` | `postgres:18`                          | compose network only  |

Caddy terminates TLS and proxies to `api:3000`. The API trusts `X-Forwarded-For` (`TRUST_PROXY=true`)
only because nothing except Caddy can reach it. On start the `api` container applies every pending
migration and only then starts the server. The API process also runs the background jobs
(`RUN_WORKER=true`).

All commands run from the repository root. Prerequisites: Docker with the Compose plugin (Docker
Desktop on Windows with the WSL2 backend), Node 24 (only to generate secrets) and `gpg` (GnuPG; it
ships with Git for Windows, and is the `gnupg` package on Debian/Ubuntu).

## Run locally

1. Create the environment file and fill it in:

   ```bash
   cp deploy/.env.example deploy/.env
   chmod 600 deploy/.env
   ```

   Generate the three secrets with node and paste them into `deploy/.env`:

   ```bash
   node -e "console.log(require('node:crypto').randomBytes(24).toString('hex'))"     # POSTGRES_PASSWORD
   node -e "console.log(require('node:crypto').randomBytes(48).toString('base64'))"  # JWT_SECRET
   node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"  # DATA_ENCRYPTION_KEY
   ```

   `docker compose` refuses to start while `POSTGRES_PASSWORD`, `JWT_SECRET` or
   `DATA_ENCRYPTION_KEY` is empty or missing. `deploy/.env` is git-ignored; never commit it.

2. Start the stack:

   ```bash
   docker compose -f deploy/docker-compose.yml --env-file deploy/.env up -d --build --wait
   ```

3. Create the owner once (the values are read from your shell and travel over stdin, so the
   password is on no command line). Put `OWNER_EMAIL`, `OWNER_PASSWORD` (at least 12 characters) and
   `OWNER_COMPANY_NAME` in `deploy/.env`, then:

   ```bash
   set -a; . deploy/.env; set +a
   printf '%s\n%s\n%s\n' "$OWNER_EMAIL" "$OWNER_PASSWORD" "$OWNER_COMPANY_NAME" \
     | docker compose -f deploy/docker-compose.yml --env-file deploy/.env exec -T api sh -c \
       'IFS= read -r OWNER_EMAIL && IFS= read -r OWNER_PASSWORD && IFS= read -r OWNER_COMPANY_NAME && export OWNER_EMAIL OWNER_PASSWORD OWNER_COMPANY_NAME && exec node --import tsx src/cli/seed-owner.ts'
   ```

   The command prints `owner created: <email>`, or `owner already exists; nothing changed` when run
   again. It is the same code as `pnpm --filter @bh/api seed:owner`.

4. Open <https://localhost/health> (accept the local Caddy certificate once); it returns
   `{"status":"ok"}`. Stop with `docker compose -f deploy/docker-compose.yml --env-file deploy/.env down`
   (add `-v` only to delete the database volume).

`bash deploy/scripts/smoke-compose.sh` runs the whole chain unattended in its own throwaway project
(`bh-smoke`, ports 8080/8443) and records the result in `deploy/smoke-result.log`.

## VPS runbook

1. Create a DNS A record for the API host name (for example `api.example.ro`) pointing at the server.
2. Open the firewall for ports 80 and 443 only. Postgres and the API publish no ports.
3. Install Docker, the Compose plugin and `gnupg`; clone the repository.
4. `cp deploy/.env.example deploy/.env`, generate the secrets as above, set
   `SITE_ADDRESS=api.example.ro`, then `chmod 600 deploy/.env`.
   Caddy obtains and renews the certificate itself (ports 80 and 443 must be reachable).
5. `docker compose -f deploy/docker-compose.yml --env-file deploy/.env up -d --build --wait`, then
   seed the owner as in step 3 above.
6. Optional hardening: pin the base images (`node:24-bookworm-slim`, `postgres:18`, `caddy:2`) by
   digest once the first deploy works, and keep the host patched.

## Backup encryption and keys

Every backup is a `pg_dump` custom-format archive that GnuPG encrypts while it is written
(`gpg --symmetric`, AES-256, with an integrity check), so no plaintext dump ever exists on disk.
The file is `deploy/backups/bh-<UTC timestamp>.dump.gpg`, mode 600, in a git-ignored, owner-only
directory.

**The backup key** is a separate, random passphrase file. Create it once, with owner-only
permissions, outside the repository:

```bash
mkdir -p ~/.config/businesshelper
(umask 077; node -e "process.stdout.write(require('node:crypto').randomBytes(48).toString('base64'))" > ~/.config/businesshelper/backup.key)
```

- `BACKUP_KEY_FILE` overrides the path. On the VPS use a root-only path such as
  `/etc/businesshelper/backup.key` with `chmod 600`.
- `BACKUP_KEY_FILE` and `BACKUP_DIR` are shell variables of the scripts and deliberately not part of
  `deploy/.env`.
- The key never sits in the repository, in the backup directory or in any copy of the backups.
  `backup.sh` and `restore-test.sh` refuse to run, before any Docker call, when the key file is
  missing, shorter than 32 characters, or lies inside the repository or the backup directory. The
  scripts never generate a key and never fall back to an unencrypted dump.
- It is distinct from `DATA_ENCRYPTION_KEY` and `JWT_SECRET` (in `deploy/.env`), which also stay out
  of the backup destination. A stolen backup therefore holds only ciphertext, and even once decrypted
  the stored CNP column is AES-256-GCM ciphertext under `DATA_ENCRYPTION_KEY`. Back
  `DATA_ENCRYPTION_KEY` up separately from the dumps too: without it the CNPs in a restored database
  are unrecoverable.
- **Keep a second copy of the backup key in your password manager.** Losing the key makes every
  backup unreadable. When you rotate the key, keep the old one until every backup made with it has
  expired.

## Backup and restore

```bash
bash deploy/scripts/backup.sh          # prints the path of the new bh-<timestamp>.dump.gpg
bash deploy/scripts/restore-test.sh    # restores the newest backup into a scratch database
```

`restore-test.sh` accepts an explicit file: `bash deploy/scripts/restore-test.sh path/to/bh-....dump.gpg`.
It decrypts with the backup key, restores into a scratch database (`restore_check_<timestamp>`)
inside the postgres container, compares the row count of every public table with the live database
and drops the scratch database again. Expect `RESTORE OK tables=<n>`. Run it while the application
is idle so counts cannot move between the dump and the comparison.

`DECRYPT FAILED` means a wrong key or a damaged or tampered file; nothing is restored in that case.
`backup.sh` writes a `.partial` file and renames it only after the encrypted file has been decrypted
back into `pg_restore --list`, so an interrupted backup never looks complete.

To restore for real (disaster recovery), decrypt to a pipe and let `pg_restore` read a file in the
container exactly as `restore-test.sh` does, targeting a new empty database first; swap it in only
after the row counts check out.

## Steps left to the real deploy (before Phase 4, per D-12)

Phase 1 delivers the encrypted backup script and the tested local restore. These two steps come
with the real deploy:

- **Scheduling:** run `deploy/scripts/backup.sh` nightly (cron or a systemd timer) on the VPS, with
  `BACKUP_KEY_FILE` pointing at the root-only key file.
- **Off-site shipping:** copy the already encrypted `.dump.gpg` files to an S3-compatible bucket
  (Backblaze B2, Cloudflare R2, Hetzner Object Storage) with `restic` or `rclone`, followed by a
  restore test from the off-site copy. If `restic` is used, its repository password is one more
  secret and is stored apart from the backup key.

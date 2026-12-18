# BusinessHelper API image (plan 01-10, D-11).
# Build context is the repository root:  docker build -f deploy/Dockerfile .
# The API runs from TypeScript sources through tsx (a runtime dependency of @bh/api), exactly as
# `pnpm start` does in development, so the image needs no separate build step.
FROM node:24-bookworm-slim

ENV NODE_ENV=production

# pnpm is pinned to the version in the root package.json "packageManager" field.
RUN npm install --global pnpm@12.29.0

WORKDIR /app

# Dependency layer: workspace manifests and the lockfile first, so source edits do not re-install.
# Production dependencies of @bh/api and its workspace packages only; embedded-postgres,
# drizzle-kit, vitest and the other devDependencies stay out of the image.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/api/package.json apps/api/package.json
COPY packages/contracts/package.json packages/contracts/package.json
COPY packages/fiscal/package.json packages/fiscal/package.json
RUN pnpm install --frozen-lockfile --prod --filter "@bh/api..."

# Sources: the API, its migrations and the two workspace packages it imports (exports point at src/).
COPY apps/api/tsconfig.json apps/api/drizzle.config.ts apps/api/
COPY apps/api/src apps/api/src
COPY apps/api/drizzle apps/api/drizzle
COPY packages/contracts/tsconfig.json packages/contracts/tsconfig.json
COPY packages/contracts/src packages/contracts/src
COPY packages/fiscal/tsconfig.json packages/fiscal/tsconfig.json
COPY packages/fiscal/src packages/fiscal/src

WORKDIR /app/apps/api

# Non-root (T-1-43). The application writes nothing to disk; logs go to stdout.
USER node

EXPOSE 3000

HEALTHCHECK --interval=10s --timeout=5s --start-period=40s --retries=6 \
  CMD node -e "fetch('http://127.0.0.1:3000/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

# Apply every pending migration first; start the server only if that succeeded. exec makes node
# PID 1's replacement so SIGTERM reaches the server's graceful shutdown.
CMD ["sh", "-c", "node --import tsx src/db/migrate.ts && exec node --import tsx src/main.ts"]

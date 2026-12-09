# API image. Build context is the repository root (see docker-compose.yml).
# Multi-arch base: works on Raspberry Pi (linux/arm64) and x86 servers.
FROM node:22-bookworm-slim AS base
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app

FROM base AS build
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY client/package.json client/
RUN npm ci --workspace server --include-workspace-root=false --no-audit --no-fund
COPY server server
# Generates the Prisma engine for this CPU (arm64 on the Pi), then compiles TypeScript.
RUN cd server && npx prisma generate && npx tsc -p tsconfig.build.json

FROM base AS runtime
ENV NODE_ENV=production
# pg_dump for "Back up now" in the Super admin portal. Debian's own client is version 15, which
# cannot dump the Postgres 16 server, so the client comes from the PostgreSQL project's apt repo.
RUN apt-get update \
  && apt-get install -y --no-install-recommends postgresql-common \
  && /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh -y \
  && apt-get install -y --no-install-recommends postgresql-client-16 \
  && rm -rf /var/lib/apt/lists/*
# Dev dependencies stay in the image so `npm run db:seed` (tsx) works inside the container.
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/server ./server
WORKDIR /app/server
RUN mkdir -p /app/server/uploads && chown -R node:node /app/server
USER node
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD node -e "fetch('http://localhost:4000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# Apply pending database migrations, then start the API.
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/index.js"]

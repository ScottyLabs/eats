# Builds the dining API for testing the production bundle locally (see apps/dining-api/README.md).
# Build it from the repository root, which holds the pnpm lockfile. Deployments are built by kennel from flake.nix.
FROM node:24-slim AS build
RUN corepack enable
WORKDIR /app

# install dependencies first so they are cached until a lockfile or package.json changes
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/dining-api/package.json apps/dining-api/
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile --filter @cmueats/api

COPY apps/dining-api apps/dining-api
RUN pnpm --filter @cmueats/api build

# dist/ is self-contained (see build.mjs), so the final image only needs node
FROM node:24-slim
WORKDIR /app
COPY --from=build /app/apps/dining-api/dist ./
USER node
EXPOSE 5010
# applies migrations, then starts the server
CMD ["node", "--enable-source-maps", "main.js"]

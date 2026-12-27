# CMUEats™

This is the monorepo for CMUEats™, an app that keep track of the statuses of various dining locations across the Pittsburgh campus of Carnegie Mellon University.

Visit the site at <https://cmueats.com>, and the staging version at <https://eats-web-staging.scottylabs.net>.

Visit the api at <https://api.cmueats.com/>, and the staging version at <https://eats-api-staging.scottylabs.net/>.

## Monorepo

This monorepo consists of two projects: the frontend (`apps/web`) and a backend named _Dining API_ (`apps/dining-api`), all written in TypeScript and managed by [pnpm](https://pnpm.io/).

Install packages using

```sh
pnpm install
```

## Local development

You need `pnpm` and `docker` if you want to run the backend.

```sh
pnpm env:init # this creates cmueats.env in ~/.config and symlink it to .env so that the env can be shared between different worktrees
```

> If you have developed cmueats before pr #866, please run `docker compose down -v` first to remove the old volumn data since the pr upgrades the docker postgresql to v19. Remind you that this will delete all the data in the db, so proceed with caution.

- Frontend only: `VITE_API_URL` defaults to the staging API, so running `pnpm dev:web` to start the frontend is all you need.
- Full-stack: run `docker compose up -d`, then `pnpm db:push` once for a fresh database to create the tables, then `pnpm dev` to start both apps from source for hot reloading. Run `pnpm db:push` again after changing the schema in `apps/dining-api/src/db/schema.ts` or resetting the database. Also remember to set `VITE_API_URL` to `http://localhost:5010` to use the local backend instead of the staging one.

See the READMEs in [apps/web](apps/web/README.md) and [apps/dining-api](apps/dining-api/README.md) for details.

Before opening a PR, run `pnpm check` (formatting, linting, type-checking and tests, with `pnpm db:start` running for the database tests). CI runs the same command. Linting and type-checking still fail on errors that predate the kennel migration, so CI stays red until those are fixed.

## Deployment

[Kennel](https://docs.kennel.scottylabs.org/guides/deploying/) builds and deploys both apps from `flake.nix`:

- `main`, `staging` and `dev` deploy to `eats-web-<branch>.scottylabs.net` (the site) and `eats-api-<branch>.scottylabs.net` (the Dining API), and every PR gets a preview at `eats-*-pr-<number>.scottylabs.net`
- production is also served on `cmueats.com` and `api.cmueats.com`
- secrets come from OpenBao and are declared in `secretspec.toml`; the frontend's public values (`PUBLIC_*`) are served at `/_kennel/env.json`

You only need [Nix](https://docs.kennel.scottylabs.org/guides/local-development/#installing-nix) to change the deployment itself, for example to test a build with `nix build .#sites.x86_64-linux.web.package` or `nix build .#services.x86_64-linux.api.package`. Entering `nix develop` installs kennel's git hooks, which then refuse commits made outside the dev shell (`git commit --no-verify` skips them).

## Other Documentations

Other important documentations about CMUEats are written in markdown and located at `./docs`.

TODO:
important items to be documented:

1. testing
1. monorepo
1. backend (rating system?)
1. db management
1. deploying
1. frontend code structure
1. everything else on notion

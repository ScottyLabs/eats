# CMUEats™

This is the monorepo for CMUEats™, an app that keep track of the statuses of various dining locations across the Pittsburgh campus of Carnegie Mellon University.

Visit the site at [https://cmueats.com], and the staging version at [https://staging.cmueats.com].

Visit the api at [https://api.cmueats.com/], and the staging version at [https://api.staging.cmueats.com/].

## Monorepo

This monorepo consists of two projects: the frontend and a backend named _Dining API_, all written in TypeScript and managed by [pnpm](https://pnpm.io/).

Install packages using

```sh
pnpm install
```

## Starting development

Make sure you have env variables saved in a top-level `.env` under the respective folders `apps/web` and `apps/dining-api`. Our env variables should be on our [Notion page](https://app.notion.com/p/wiki-scottylabs/CMU-Eats-27496192554c80faa3fdce530494bb77).

Frontend: `pnpm -F @cmueats/web dev`
Backend:

```bash
pnpm -F @cmueats/api db:start
pnpm -F @cmueats/api db:push # if this is your first time running the db
pnpm -F @cmueats/api dev
```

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

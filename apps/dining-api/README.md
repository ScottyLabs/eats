# Dining API

Visit the api [here](https://api.cmueats.com/).
Visit the staging api [here](https://eats-api-staging.scottylabs.net/).

Welcome! We're excited to have you join CMU Eats! (alternatively spelled cmueats). Documentation can be found on our [Notion page](https://app.notion.com/p/wiki-scottylabs/CMU-Eats-27496192554c80faa3fdce530494bb77). All communication will happen on the ScottyLabs Slack under the cmueats channel.

This Dining API scrapes location data from the CMU dining sites and distributes it as a RESTful API.

To build and run the service, you'll need [pnpm](https://pnpm.io/) and [Docker](https://docs.docker.com/get-docker/) (for the local database),
which you should install beforehand.

The API lives in the CMUEats monorepo. Clone it to your computer by running

```
git clone https://git.cmu.dev/ScottyLabs/eats.git
```

after making sure you have [git](https://git-scm.com/downloads) downloaded.

If you already have the node_modules folder or package-lock.json from previous versions of the Dining API, please remove them before continuing.

Now install the dependencies by 'cd'-ing into the root of the repository and running:

```sh
pnpm install
```

Then initialize the `.env` by running `pnpm env:init` and fill in the values (ask on Slack).

Start your local database and the login relay, create the tables, and then start the API, with

```sh
docker compose up -d
pnpm db:push # first time only, or after resetting the database
pnpm dev
```

`pnpm db:push` syncs your local database with `src/db/schema.ts`. Run it once whenever you create or reset a database (for example after `docker compose down --volumes`), and again after you change the schema. `pnpm dev` does not apply schema changes by itself: if you forget `db:push` on a fresh database, the API still starts, but requests fail with PostgreSQL `relation "..." does not exist` errors and the background location refresh cannot save data.

`pnpm dev` from the repository root starts the API and the web app together. Set `VITE_API_URL=http://localhost:5010` in `.env` so the web app talks to your local API. Logging in goes through the dev Keycloak client (`KEYCLOAK_*` and `OIDC_*` in `.env`), which redirects to the ricochet relay at `http://localhost:8090/oauth2/callback` and from there back to the API.

To see the contents of the database, I recommend using DBeaver. You can also run `pnpm db:studio` to start up drizzle studio

## Database schema changes (important!)

When you make changes to the database schema, be sure to run `pnpm db:push` to apply them to your local db. You do not need to run it again until you change the schema or reset the database.

Before merging your PR, be sure to run `pnpm db:generate` to generate a migration file, which will then be automatically applied to the staging and production databases when deployed. (You should do this before running tests as well!)

To test if the migration files work, apply them to a fresh database by building and starting the same bundle that kennel deploys (`pnpm build`, see `build.mjs`), which applies the migrations on startup:

```sh
docker compose down --volumes && docker compose up -d # fresh database
pnpm --filter @cmueats/api build
pnpm --filter @cmueats/api start
```

If it starts without migration errors, it (probably) works in production as well. Use a fresh database because one created with `db:push` has no migration history, so `migrate` will fail with "relation already exists".

## Extra docker commands

Stop everything + delete the database volume: `docker compose down --volumes`

## Under the hood

We get the entire list of locations from `DINING_URL`, fetch location specifics under their corresponding `CONCEPT_BASE_LINK`, and retrieve soups and specials from `DINING_SOUPS_URL` and `DINING_SPECIALS_URL`, respectively. See the `process()` method in `diningParser.ts` for more details.

## Before submitting a PR

- Make sure all tests pass with `pnpm test` or `pnpm test --watch` for watch mode. The database tests need the local postgres (`pnpm db:start`), where each test creates and drops its own database.

## Random notes

the "cheerio" package is pinned at version "1.0.0-rc.12" because newer versions seem to be incompatible with jest.

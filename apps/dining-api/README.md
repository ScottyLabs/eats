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

```
pnpm install
```

Then copy `.env.example` to `.env` in the repository root and fill in the values (ask on Slack). The comments in it explain each option. Start your local database and the login relay, and then the API, with

```bash
docker compose up -d postgres ricochet # or `pnpm db:start` for just the database
cd apps/dining-api
pnpm db:push # if this is your first time running the db
pnpm dev
```

`pnpm dev` from the repository root starts the API and the web app together. Set `VITE_API_URL=http://localhost:5010` in `.env` so the web app talks to your local API. Logging in goes through the dev Keycloak client (`KEYCLOAK_*` and `OIDC_*` in `.env`), which redirects to the ricochet relay on port 8090 and from there back to the API.

To see the contents of the database, I recommend using DBeaver. You can also run `pnpm db:studio` to start up drizzle studio

## Database schema changes (important!)

When you make changes to the database schema, be sure to run `pnpm db:push` to keep your local db in sync.

Before merging your PR, be sure to run `pnpm db:generate` to generate a migration file, which will then be automatically applied to the staging and production databases when deployed. (You should do this before running tests as well!)

To test if the migration files work, you can run `docker compose up -d --build api` from the repository root, which builds the same bundle that kennel deploys (`pnpm build`, see `build.mjs`) and applies the migrations on startup. If it works locally, it (probably) works in production as well.

## Extra docker commands

Follow the API's logs: `docker compose logs -f api`
Run bash inside it (for debugging): `docker compose exec api bash`
Stop everything + delete the database volume: `docker compose down --volumes`

## Under the hood

We get the entire list of locations from `DINING_URL`, fetch location specifics under their corresponding `CONCEPT_BASE_LINK`, and retrieve soups and specials from `DINING_SOUPS_URL` and `DINING_SPECIALS_URL`, respectively. See the `process()` method in `diningParser.ts` for more details.

## Before submitting a PR

- Make sure all tests pass with `pnpm test` or `pnpm test --watch` for watch mode. The database tests need the local postgres (`pnpm db:start`), where each test creates and drops its own database.

## Random notes

the "cheerio" package is pinned at version "1.0.0-rc.12" because newer versions seem to be incompatible with jest.

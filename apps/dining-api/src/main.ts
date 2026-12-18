// production entrypoint (see build.mjs): apply migrations, then start the server
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { db } from 'db/db';

// build.mjs copies the migrations next to the bundle
await migrate(db, { migrationsFolder: fileURLToPath(new URL('./drizzle', import.meta.url)) });
await import('./server');

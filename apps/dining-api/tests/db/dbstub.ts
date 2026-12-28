import { DBType, initDBConnection } from 'db/db';
import { Pool } from 'pg';
import { test as baseTest, inject } from 'vitest';


export const dbTest = baseTest.extend<{
    ctx: {
        db: DBType;
        pool: Pool;
    };
}>({
    // copies the db schema to a separate database
    ctx: async ({ task }, use) => {
        console.log("making clone db", task.id);
        const scrapDBName = "test_" + task.id;
        const { connectionURL, templateDatabaseName } = inject("postgres")
        let [pool, db] = initDBConnection(connectionURL.toString());
        await db.execute(`DROP DATABASE IF EXISTS "${scrapDBName}"`) // for test live reload
        await db.execute(`CREATE DATABASE "${scrapDBName}" WITH TEMPLATE ${templateDatabaseName}`)
        pool.end();

        const scrapDBUrl = new URL(connectionURL);
        scrapDBUrl.pathname = scrapDBName;
        [pool, db] = initDBConnection(scrapDBUrl.toString());

        use({ pool, db });
    },
});

dbTest.afterEach(({ ctx }) => {
    ctx.pool.end();
});

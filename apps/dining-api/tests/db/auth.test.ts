import { createUserSession, fetchUserSession } from 'db/auth';
import { userTable } from 'db/schema';
import { dbTest } from './dbstub';
import { isNull } from 'drizzle-orm';

describe('auth tests', () => {
    dbTest.concurrent('test invalid emails', async ({ ctx: { db } }) => {
        expect(
            await createUserSession(db, {
                keycloakId: '1',
                email: '1@2.com',
                firstName: 'John',
                lastName: 'Smith',
                pfpURL: 'ok.com',
            }),
        ).toBe(undefined);
        expect(
            await createUserSession(db, {
                keycloakId: '1',
                email: 'hi@gmail.com',
                firstName: 'John',
                lastName: 'Smith',
                pfpURL: 'ok.com',
            }),
        ).toBe(undefined);
        expect(
            await createUserSession(db, {
                keycloakId: '1',
                email: 'e@fakecmu.edu',
                firstName: 'John',
                lastName: 'Smith',
                pfpURL: 'ok.com',
            }),
        ).toBe(undefined);
        expect(
            await createUserSession(db, {
                keycloakId: '1',
                email: 'e@andrew.cmu.edu',
                firstName: 'John',
                lastName: 'Smith',
                pfpURL: 'ok.com',
            }),
        ).not.toBe(undefined);
        expect(
            await createUserSession(db, {
                keycloakId: '1',
                email: 'e@cmu.edu',
                firstName: 'John',
                lastName: 'Smith',
                pfpURL: 'ok.com',
            }),
        ).not.toBe(undefined);
    });
    dbTest.concurrent('happy path', async ({ ctx: { db } }) => {
        const sessionId = await createUserSession(db, {
            keycloakId: '1',
            email: 'e@andrew.cmu.edu',
            firstName: 'John',
            lastName: 'Smith',
            pfpURL: 'ok.com',
        });

        const user = await fetchUserSession(db, sessionId!);
        expect(user).toMatchObject({
            keycloakId: '1',
            email: 'e@andrew.cmu.edu',
            firstName: 'John',
            lastName: 'Smith',
            pictureUrl: 'ok.com',
        });
        const noUser = await fetchUserSession(db, 'bleh');
        expect(noUser).toBe(null);
    });
    dbTest.concurrent('undefined fields', async ({ ctx: { db } }) => {
        const sessionId = await createUserSession(db, {
            keycloakId: '1',
            email: 'e@andrew.cmu.edu',
            firstName: undefined,
            lastName: undefined,
            pfpURL: undefined,
        });

        const user = await fetchUserSession(db, sessionId!);
        expect(user).toMatchObject({
            keycloakId: '1',
            email: 'e@andrew.cmu.edu',
            firstName: null,
            lastName: null,
            pictureUrl: null
        });
    });
    dbTest.concurrent('updating user', async ({ ctx: { db } }) => {
        const sessionId1 = await createUserSession(db, {
            keycloakId: '1',
            email: 'e@andrew.cmu.edu',
            firstName: undefined,
            lastName: undefined,
            pfpURL: undefined,
        });
        const sessionId2 = await createUserSession(db, {
            keycloakId: '1',
            email: 'e@andrew.cmu.edu',
            firstName: 'Defined',
            lastName: undefined,
            pfpURL: undefined,
        });

        const user = await fetchUserSession(db, sessionId1!);
        expect(user).toMatchObject({
            keycloakId: '1',
            email: 'e@andrew.cmu.edu',
            firstName: 'Defined',
        });
    });
    dbTest.concurrent('updating user (adding null fields)', async ({ ctx: { db } }) => {
        const sessionId1 = await createUserSession(db, {
            keycloakId: '1',
            email: 'e@andrew.cmu.edu',
            firstName: 'defined',
            lastName: undefined,
            pfpURL: undefined,
        });
        const sessionId2 = await createUserSession(db, {
            keycloakId: '1',
            email: 'e@andrew.cmu.edu',
            firstName: undefined, // loses first name
            lastName: undefined,
            pfpURL: undefined,
        });

        const user = await fetchUserSession(db, sessionId1!);
        expect(user).toMatchObject({
            keycloakId: '1',
            email: 'e@andrew.cmu.edu',
            firstName: null,
        });
    });
});

describe('linking users from before keycloak', () => {
    dbTest.concurrent('the first keycloak login links the google user with the same email', async ({ ctx: { db } }) => {
        const [legacyUser] = await db
            .insert(userTable)
            .values({ googleId: '123456789012345678901', email: 'e@andrew.cmu.edu', firstName: 'Old' })
            .returning();

        const sessionId = await createUserSession(db, {
            keycloakId: 'kc-1',
            email: 'E@Andrew.CMU.edu',
            firstName: 'New',
            lastName: 'Name',
            pfpURL: undefined,
        });

        expect(await fetchUserSession(db, sessionId!)).toMatchObject({
            id: legacyUser!.id,
            googleId: '123456789012345678901',
            keycloakId: 'kc-1',
            email: 'e@andrew.cmu.edu',
            firstName: 'New',
            lastName: 'Name',
        });
        expect(await db.select().from(userTable)).toHaveLength(1);
    });
    dbTest.concurrent('the first keycloak login links the google user with the same email, further keycloak logins are keyed by kc_id instead of email', async ({ ctx: { db } }) => {
        const [legacyUser] = await db
            .insert(userTable)
            .values({ googleId: '123456789012345678901', email: 'e@andrew.cmu.edu', firstName: 'Old' })
            .returning();

        const sessionId = await createUserSession(db, {
            keycloakId: 'kc-1',
            email: 'E@Andrew.CMU.edu',
            firstName: 'New',
            lastName: 'Name',
            pfpURL: undefined,
        });

        expect(await fetchUserSession(db, sessionId!)).toMatchObject({
            id: legacyUser!.id,
            googleId: '123456789012345678901',
            keycloakId: 'kc-1',
            email: 'e@andrew.cmu.edu',
            firstName: 'New',
            lastName: 'Name',
        });
        const sessionId2 = await createUserSession(db, {
            keycloakId: 'kc-1',
            email: 'different@cmu.edu',
            firstName: 'New',
            lastName: 'Name',
            pfpURL: undefined,
        });
        expect(await fetchUserSession(db, sessionId2!)).toMatchObject({
            id: legacyUser!.id,
            googleId: '123456789012345678901',
            keycloakId: 'kc-1',
            email: 'different@cmu.edu',
            firstName: 'New',
            lastName: 'Name',
        });
        expect(await db.select().from(userTable)).toHaveLength(1);
    });
    dbTest.concurrent('returning users are found by their keycloak id', async ({ ctx: { db } }) => {
        const login = (email: string) =>
            createUserSession(db, {
                keycloakId: 'kc-1',
                email,
                firstName: undefined,
                lastName: undefined,
                pfpURL: undefined,
            });
        const firstUser = await fetchUserSession(db, (await login('e@andrew.cmu.edu'))!);
        const renamedUser = await fetchUserSession(db, (await login('e@cmu.edu'))!);

        expect(renamedUser).toMatchObject({ id: firstUser!.id, email: 'e@cmu.edu' });
        expect(await db.select().from(userTable)).toHaveLength(1);
    });
    dbTest.concurrent('concurrent first logins create a single user', { repeats: 10 }, async ({ ctx: { db } }) => {

        const sessionIds = await Promise.all(
            Array(50).fill(undefined).map(() =>
                createUserSession(db, {
                    keycloakId: 'kc-1',
                    email: 'e@andrew.cmu.edu',
                    firstName: undefined,
                    lastName: undefined,
                    pfpURL: undefined,
                }),
            ),
        );

        const users = await Promise.all(sessionIds.map((sessionId) => fetchUserSession(db, sessionId!)));
        expect(new Set(users.map((user) => user!.id)).size).toBe(1);
        expect(await db.select().from(userTable)).toHaveLength(1);
    });

    // test itself does not have .concurrent because of the console.log mocking (set it to concurrent and the test fails, lol)
    dbTest('concurrent google account upgrades only upgrades account once', { repeats: 10 }, async ({ ctx: { db } }) => {
        const [legacyUser1] = await db
            .insert(userTable)
            .values({ googleId: '123456789012345678901', email: '1@andrew.cmu.edu', firstName: 'Old', lastName: "mmk" })
            .returning();
        const consoleSpy = vi.spyOn(console, 'log')
        const sessionIds = await Promise.all(
            Array(50).fill(undefined).map(() =>
                createUserSession(db, {
                    keycloakId: 'kc-1',
                    email: '1@andrew.cmu.edu',
                    firstName: undefined,
                    lastName: "rawr",
                    pfpURL: "pfp",
                }),
            ),
        );


        expect(consoleSpy.mock.calls.reduce<number>((val, [msg]) => val + (msg === "UPGRADED GOOGLE ACCOUNT [this log is required for tests btw]" ? 1 : 0), 0)).toBe(1)
        const users = await Promise.all(sessionIds.map((sessionId) => fetchUserSession(db, sessionId!)));
        users.forEach(user => expect(user).toMatchObject({
            id: legacyUser1!.id,
            keycloakId: 'kc-1',
            email: '1@andrew.cmu.edu',
            firstName: null,
            lastName: "rawr",
            pictureUrl: "pfp",
        }))
        expect(await db.select().from(userTable)).toHaveLength(1);

    });

    // multiple emails per kc
    dbTest.concurrent('kc user changes email, but that email previously was a google account (we don\'t link the second one)', async ({ ctx: { db } }) => {
        const [legacyUser1] = await db
            .insert(userTable)
            .values({ googleId: '123456789012345678901', email: '1@andrew.cmu.edu', firstName: 'Old' })
            .returning();
        const [_] = await db
            .insert(userTable)
            .values({ googleId: '123456789012345678902', email: '2@andrew.cmu.edu', firstName: 'Old' })
            .returning(); // legacy user 2, we cannot upgrade this one because kc-1 is already tied to 1@andrew.cmu.edu

        const sessionId1 = await createUserSession(db, {
            keycloakId: 'kc-1',
            email: '1@Andrew.CMU.edu',
            firstName: 'New',
            lastName: 'Name',
            pfpURL: undefined,
        });

        expect(await fetchUserSession(db, sessionId1!)).toMatchObject({
            id: legacyUser1!.id,
            googleId: '123456789012345678901',
            keycloakId: 'kc-1',
            email: '1@andrew.cmu.edu',
            firstName: 'New',
            lastName: 'Name',
        });
        const sessionId2 = await createUserSession(db, {
            keycloakId: 'kc-1',
            email: '2@Andrew.CMU.edu', // oh noes
            firstName: 'New',
            lastName: 'Name',
            pfpURL: undefined,
        });

        expect(await fetchUserSession(db, sessionId2!)).toMatchObject({
            id: legacyUser1!.id,
            googleId: '123456789012345678901',
            keycloakId: 'kc-1',
            email: '2@andrew.cmu.edu',
            firstName: 'New',
            lastName: 'Name',
        });
    })

    // race is actually incredibly difficult to replicate in the code, unless you intentionally wait 1s before doing any upgrade, lol
    dbTest.concurrent('race same keycloak user upgrading multiple google accounts', { repeats: 1 }, async ({ ctx: { db } }) => {
        const [legacyUser1] = await db
            .insert(userTable)
            .values({ googleId: '123456789012345678901', email: '1@andrew.cmu.edu', firstName: 'Old' })
            .returning();
        const [_] = await db
            .insert(userTable)
            .values({ googleId: '123456789012345678902', email: '2@andrew.cmu.edu', firstName: 'Old' })
            .returning(); // legacy user 2, we cannot upgrade this one because kc-1 is already tied to 1@andrew.cmu.edu

        const sessionIds = await Promise.all([createUserSession(db, {
            keycloakId: 'kc-1',
            email: '1@Andrew.CMU.edu',
            firstName: 'New',
            lastName: 'Name',
            pfpURL: undefined,
        }), createUserSession(db, {
            keycloakId: 'kc-1',
            email: '2@Andrew.CMU.edu', // oh noes
            firstName: 'New',
            lastName: 'Name',
            pfpURL: undefined,
        })]);
        expect(await db.select().from(userTable).where(isNull(userTable.keycloakId))).toHaveLength(1); // 1 of the accounts should not have been upgraded
    })
    dbTest.concurrent('multiple kc_ids per email (the second login should not override the first account)', async ({ ctx: { db } }) => {

        // new keycloak account *should not* steal the prior account's data.
        const [legacyUser1] = await db
            .insert(userTable)
            .values({ googleId: '123456789012345678901', email: '1@andrew.cmu.edu', firstName: 'Old' })
            .returning();

        const sessionId1 = await createUserSession(db, {
            keycloakId: 'kc-1',
            email: '1@Andrew.CMU.edu',
            firstName: 'New',
            lastName: 'Name',
            pfpURL: undefined,
        });

        expect(await fetchUserSession(db, sessionId1!)).toMatchObject({
            id: legacyUser1!.id,
            googleId: '123456789012345678901',
            keycloakId: 'kc-1',
            email: '1@andrew.cmu.edu',
            firstName: 'New',
            lastName: 'Name',
        });
        const sessionId2 = await createUserSession(db, {
            keycloakId: 'kc-2',
            email: '1@Andrew.CMU.edu', // different keycloak id, same email
            firstName: 'someone',
            lastName: 'else',
            pfpURL: undefined,
        });

        expect(await fetchUserSession(db, sessionId1!)).toMatchObject({
            id: legacyUser1!.id,
            googleId: '123456789012345678901',
            keycloakId: 'kc-1',
            email: '1@andrew.cmu.edu',
            firstName: 'New',
            lastName: 'Name',
        });
        expect(await fetchUserSession(db, sessionId2!)).toMatchObject({
            googleId: null, // no prior linkage here
            keycloakId: 'kc-2',
            email: '1@andrew.cmu.edu',
            firstName: 'someone',
            lastName: 'else',
        });
        expect(await db.select().from(userTable)).toHaveLength(2);

    })
});

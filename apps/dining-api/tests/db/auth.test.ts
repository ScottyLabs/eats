import { createUserSession, fetchUserSession } from 'db/auth';
import { userTable } from 'db/schema';
import { dbTest } from './dbstub';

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
    dbTest.concurrent('concurrent first logins create a single user', async ({ ctx: { db } }) => {
        const sessionIds = await Promise.all(
            [1, 2, 3].map(() =>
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
});

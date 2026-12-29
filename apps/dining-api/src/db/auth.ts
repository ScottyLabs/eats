import { notifySlack } from 'utils/slack';
import { DBType } from './db';
import { userSessionTable, userTable } from './schema';
import { and, eq, isNull } from 'drizzle-orm';
import { conflictUpdateSet } from './util';
import { wait } from 'utils/generic';

interface User {
    firstName: string | undefined;
    lastName: string | undefined;
    pfpURL: string | undefined;
    email: string | undefined;
    /** the `sub` claim of the Keycloak ID token */
    keycloakId: string | undefined;
}

/**
 * Creates a session for the user, and adds user to database if new user
 * @param db
 * @param user
 * @returns User session id, or undefined if failed to create session
 */
export async function createUserSession(db: DBType, user: User) {
    if (user.keycloakId === undefined) return;
    if (user.email === undefined || user.email.match(/^.+@(?:[^@]+\.)?cmu\.edu$/i) === null) {
        notifySlack(`Skipped adding user with email ${user.email}`);
        return;
    }
    const dbUserEntry = await createOrUpdateUser(db, {
        ...user,
        keycloakId: user.keycloakId,
        email: user.email.toLowerCase(),
    });
    if (dbUserEntry === undefined) return;

    const newSession = (
        await db
            .insert(userSessionTable)
            .values({
                userId: dbUserEntry.id,
                expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30 days
                sessionId: crypto.randomUUID(),
            })
            .returning()
    )[0];
    return newSession?.sessionId;
}

/**
 * Register or update a new account based on Keycloak login metadata. We have both legacy Google users (those who signed in through Google OIDC in the past) and Keycloak users (those who signed in through ScottyLabs' Keycloak).
 * Google accounts are uniquely identified by their email, while keycloak accounts are uniquely identified by their keycloak id.
 * 
 * 
 * Google accounts can only be upgraded to keycloak accounts. Keycloak accounts then never change keycloak ids just because a new keycloak accounts shares an email with an old one. This is to prevent a separate keycloak user with the same email from stealing an existing keycloak user's data.
 * Furthermore, a keycloak account cannot relink themselves to another Google account.
 * This is to prevent the following:
 * - A@gmail.com and B@gmail.com are both google users. user logs in with A@gmail.com through keycloak, then changes their email to B@gmail.com, and logs in again. Technically, the correct thing to do would be to combine all data from the two accounts together, but that requires a good amount of maintenance overhead and dramatically increases code complexity for a case that probably will never happen. So instead we just overwrite the original keycloak account email with B@gmail.com and keep the original google account (also with B@gmail.com) intact.
 * Please see the last few tests in `auth.test.ts` for more details
 * */
async function createOrUpdateUser(db: DBType, user: User & { keycloakId: string; email: string }) {

    const profile = {
        email: user.email,
        firstName: user.firstName ?? null, // map undefined to null so Drizzle actually sets them to NULL instead of just ignoring the field and keeping the stale value
        lastName: user.lastName ?? null,
        pictureUrl: user.pfpURL ?? null,
        keycloakId: user.keycloakId,
        createdAt: new Date(),
        updatedAt: new Date(),
    };

    // this upgrade returns undefined if any of the following are true
    // a) there are no prior google accounts to upgrade
    // b) there is a google account to upgrade, but another txn concurrently upgraded the same user from a different gmail. we'll just catch the error and then insert as normal.
    // c) there is a google account to upgrade, but this user's keycloak account already exists (conflict on unique kc_id when we try to upgrade this row), so we cannot upgrade another google account
    const priorGoogleAccount = (await db.update(userTable).set(profile).where(and(eq(userTable.email, user.email), isNull(userTable.keycloakId))).returning().catch(() => [undefined]))[0];
    if (priorGoogleAccount !== undefined) {
        console.log("UPGRADED GOOGLE ACCOUNT [this log is required for tests btw]")
        return priorGoogleAccount; // we've upgraded a google account to a keycloak one!
    }

    // add the full entry, without linking to anything
    // a concurrent txn may have already created an account with the same keycloak id, in which case we just override the other fields
    return (
        await db
            .insert(userTable)
            .values(profile)
            .onConflictDoUpdate({
                target: [userTable.keycloakId],
                set: conflictUpdateSet(userTable, ['updatedAt', 'keycloakId', 'firstName', 'lastName', 'pictureUrl', 'email']),
            })
            .returning()
    )[0];


}
export type DBUser = typeof userTable.$inferSelect;
export async function fetchUserSession(db: DBType, sessionId: string): Promise<DBUser | null> {
    const session = (
        await db
            .select()
            .from(userSessionTable)
            .where(eq(userSessionTable.sessionId, sessionId))
            .innerJoin(userTable, eq(userSessionTable.userId, userTable.id))
    )[0];
    if (session === undefined || +session.sessions.expiresAt < Date.now()) return null;
    return session.users;
}

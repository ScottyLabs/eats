import { notifySlack } from 'utils/slack';
import { DBType } from './db';
import { userSessionTable, userTable } from './schema';
import { eq } from 'drizzle-orm';
import { conflictUpdateSet } from './util';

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
 * Finds the user by their Keycloak account, falling back to their email. Users from before the move to Keycloak
 * (who signed in with Google) have no Keycloak id yet, so their first Keycloak login links their account by email,
 * keeping their reviews. Keycloak only signs in CMU users through Entra, so the email is trustworthy.
 */
async function createOrUpdateUser(db: DBType, user: User & { keycloakId: string; email: string }) {
    const profile = {
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        pictureUrl: user.pfpURL,
    };
    const linkedUser = (await db.select().from(userTable).where(eq(userTable.keycloakId, user.keycloakId)))[0];
    if (linkedUser !== undefined) {
        return (
            await db
                .update(userTable)
                .set({ ...profile, updatedAt: new Date() })
                .where(eq(userTable.id, linkedUser.id))
                .returning()
        )[0];
    }
    // the email is unique, so concurrent first logins also end up with a single user
    return (
        await db
            .insert(userTable)
            .values({ ...profile, keycloakId: user.keycloakId })
            .onConflictDoUpdate({
                target: userTable.email,
                set: conflictUpdateSet(userTable, ['updatedAt', 'keycloakId', 'firstName', 'lastName', 'pictureUrl']),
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

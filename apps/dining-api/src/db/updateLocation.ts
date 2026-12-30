import { ILocation } from 'types';
import { DBType } from './db';
import {
    externalIdToInternalIdTable,
    externalSourceType,
    locationDataTable,
    specialsTable,
    timeOverwritesTable,
    timesTable,
    weeklyTimeOverwritesTable,
} from './schema';
import { and, eq, gte } from 'drizzle-orm';
import { pad } from 'utils/timeUtils';
import { DateTime } from 'luxon';
async function getInternalId(db: DBType, externalId: string) {
    let [idMapping] = await db
        .select()
        .from(externalIdToInternalIdTable)
        .where(eq(externalIdToInternalIdTable.externalId, externalId));

    return idMapping?.internalId ?? crypto.randomUUID();
}

/**
 *
 * @param db
 * @param location
 * @returns the internal id of the location that was added
 */
export async function addLocationDataToDb(db: DBType, location: ILocation) {
    const internalId = await getInternalId(db, location.conceptId.toString());

    const locationDbEntry: typeof locationDataTable.$inferInsert = {
        id: internalId,
        name: location.name,
        shortDescription: location.shortDescription,
        description: location.description,
        url: location.url,
        menu: location.menu,
        location: location.location,
        coordinateLat: location.coordinates?.lat,
        coordinateLng: location.coordinates?.lng,
        acceptsOnlineOrders: location.acceptsOnlineOrders,
    };
    await db.transaction(async (tx) => {
        await tx.insert(locationDataTable).values(locationDbEntry).onConflictDoUpdate({
            target: locationDataTable.id,
            set: locationDbEntry,
        });

        const todayAsSQLString = `${location.today.year}-${pad(location.today.month)}-${pad(location.today.day)}`;
        // add specials
        await tx
            .delete(specialsTable)
            .where(and(eq(specialsTable.locationId, internalId), eq(specialsTable.date, todayAsSQLString)));
        const specials = [
            ...(location.todaysSpecials?.map((sp) => ({
                ...sp,
                type: 'special' as const,
            })) ?? []),
            ...(location.todaysSoups?.map((sp) => ({
                ...sp,
                type: 'soup' as const,
            })) ?? []),
        ];
        if (specials.length)
            await tx.insert(specialsTable).values(
                specials.map((special) => ({
                    date: todayAsSQLString,
                    locationId: internalId,
                    name: special.title,
                    description: special.description,
                    type: special.type,
                })),
            );

        // remove rows from whenever the scrape started from (aka remove entries corresponding to the last 7 days)
        await tx
            .delete(timesTable)
            .where(and(
                eq(timesTable.locationId, internalId),
                gte(timesTable.date, todayAsSQLString),
                eq(timesTable.source, "STUDENT_AFFAIRS_WEBSITE")));

        if (location.times.length) {
            await tx.insert(timesTable).values(
                location.times.map((time) => ({
                    locationId: internalId,
                    date: `${time.year}-${pad(time.month)}-${pad(time.day)}`,
                    startTime: time.startMinutesFromMidnight,
                    endTime: time.endMinutesFromMidnight,
                    source: "STUDENT_AFFAIRS_WEBSITE" as const
                })),
            );
        }

        // in case the conceptId->internalId mapping entry isn't there
        await tx
            .insert(externalIdToInternalIdTable)
            .values({
                internalId: internalId,
                externalId: location.conceptId.toString(),
                externalIdSource: "STUDENT_AFFAIRS_WEBSITE"
            })
            .onConflictDoNothing({ target: [externalIdToInternalIdTable.externalId, externalIdToInternalIdTable.externalIdSource] });
    });
    return internalId;
}
/**
 *
 * @param db
 * @param locationId
 * @param date
 * @param timeStringOverride (defaults to STUDENT_AFFAIRS_WEBSITE since I'm too lazy to update all the tests)
 * @returns if successful
 */
export async function addTimeOverride(db: DBType, locationId: string, date: string, timeStringOverride: string, forSource: externalSourceType = "STUDENT_AFFAIRS_WEBSITE") {
    const parsedDate = DateTime.fromFormat(date, 'M/d/yy');
    if (!parsedDate.isValid) {
        return false;
    }
    const rowToInsert: typeof timeOverwritesTable.$inferInsert = {
        date: parsedDate.toSQLDate(),
        locationId: locationId,
        timeString: timeStringOverride,
        forSource
    };
    await db
        .insert(timeOverwritesTable)
        .values(rowToInsert)
        .onConflictDoUpdate({
            target: [timeOverwritesTable.locationId, timeOverwritesTable.forSource, timeOverwritesTable.date],
            set: rowToInsert,
        });
    return true;
}
export async function addWeeklyTimeOverride(
    db: DBType,
    locationId: string,
    weekday: number,
    timeStringOverride: string,
    forSource: externalSourceType = "STUDENT_AFFAIRS_WEBSITE"
) {
    const rowToInsert: typeof weeklyTimeOverwritesTable.$inferInsert = {
        weekday,
        locationId: locationId,
        timeString: timeStringOverride,
        forSource: forSource
    };
    await db
        .insert(weeklyTimeOverwritesTable)
        .values(rowToInsert)
        .onConflictDoUpdate({
            target: [weeklyTimeOverwritesTable.locationId, weeklyTimeOverwritesTable.forSource, weeklyTimeOverwritesTable.weekday],
            set: rowToInsert,
        });
    return true;
}

import { avg, count, gt, sql } from 'drizzle-orm';
import {
    externalIdToInternalIdTable,
    emailTable,
    locationDataTable,
    overwritesTable,
    specialsTable,
    starReviewTable,
    timeOverwritesTable,
    timesTable,
    weeklyTimeOverwritesTable,
    reportsTable,
    externalSourceType,
} from './schema';

import { DBType } from './db';
import { notifySlack } from 'utils/slack';
import { and, eq, gte } from 'drizzle-orm';
import { parseTimeSlots } from 'containers/timeBuilder';
import { ITimeSlot } from 'containers/time/parsedTime';
import { DateTime } from 'luxon';

type RequiredProperty<T> = { [P in keyof T]: NonNullable<T[P]> };

/** More-so the database representation of a time range */
export interface DBRowTimeRange {
    date: string;
    startMinutesSinceMidnight: number;
    endMinutesSinceMidnight: number;
    source: externalSourceType;
}
export class QueryUtils {
    db: DBType;
    constructor(db: DBType) {
        this.db = db;
    }

    async getReportsAfter(startTime: DateTime, locationId?: string) {
        const reports = await this.db
            .select()
            .from(reportsTable)
            .where(
                and(
                    gt(reportsTable.createdAt, startTime.toJSDate()),
                    locationId !== undefined ? eq(reportsTable.locationId, locationId) : undefined,
                ),
            );

        return reports;
    }

    async getSpecials(todayAsSQLString: string) {
        const data = await this.db.select().from(specialsTable).where(eq(specialsTable.date, todayAsSQLString));
        return data.reduce<
            Record<
                string,
                {
                    specials?: { name: string; description: string }[];
                    soups?: { name: string; description: string }[];
                }
            >
        >((acc, special) => {
            if (acc[special.locationId] === undefined) acc[special.locationId] = {};
            if (special.type === 'special') {
                acc[special.locationId]!.specials = [
                    ...(acc[special.locationId]!.specials ?? []),
                    {
                        name: special.name,
                        description: special.description,
                    },
                ];
            } else {
                acc[special.locationId]!.soups = [
                    ...(acc[special.locationId]!.soups ?? []),
                    {
                        name: special.name,
                        description: special.description,
                    },
                ];
            }
            return acc;
        }, {});
    }
    /** Fetches non-overridden location data + open times */
    async getLocationIdToDataMap(timeSearchCutoffStr: string) {
        const locationData = await this.db
            .select()
            .from(locationDataTable)
            .leftJoin(
                timesTable,
                and(eq(locationDataTable.id, timesTable.locationId), gte(timesTable.date, timeSearchCutoffStr)),
            )
            .leftJoin(externalIdToInternalIdTable, eq(externalIdToInternalIdTable.internalId, locationDataTable.id));

        return locationData.reduce<
            Record<
                string,
                typeof locationDataTable.$inferSelect & {
                    times: DBRowTimeRange[];
                    conceptId: string | null;
                }
            >
        >((acc, { location_data, location_times, external_id_to_internal_id }) => {
            if (!acc[location_data.id]) {
                acc[location_data.id] = {
                    ...location_data,
                    times: [],
                    conceptId: null,
                };
            }
            if (location_times !== null) {
                acc[location_data.id]!.times.push({
                    startMinutesSinceMidnight: location_times.startTime,
                    endMinutesSinceMidnight: location_times.endTime,
                    date: location_times.date,
                    source: location_times.source
                });
            }
            if (external_id_to_internal_id?.externalIdSource === "STUDENT_AFFAIRS_WEBSITE") {
                acc[location_data.id]!.conceptId = external_id_to_internal_id.externalId;
            }
            return acc;
        }, {});
    }

    async getGeneralOverrides() {
        return (await this.db.select().from(overwritesTable)).reduce<
            Record<
                string,
                Omit<RequiredProperty<typeof overwritesTable.$inferSelect>, 'locationId'> // exclude locationId field, since that's our internal id
            >
        >(
            (acc, overwrite) => ({
                ...acc,
                [overwrite.locationId]: Object.fromEntries(
                    Object.entries(overwrite).filter(([key, v]) => {
                        return key !== 'locationId' && v !== null;
                    }),
                ) as RequiredProperty<typeof overwritesTable.$inferSelect>,
            }),
            {},
        );
    }

    /**
     *
     * @param earliestDate should be in SQL form YYYY-MM-DD
     * returns a map of point overrides and weekly overrides, for both grubhub and dining website data, separately
     * For each map, the data looks something like this:
     * STUDENT_AFFAIRS_WEBSITE: {
            [locationId: string]: {
                [weekday/date: string]: ITimeSlot[];
            };
        };
        GRUBHUB: {
            [locationId: string]: {
                [weekday/date: string]: ITimeSlot[];
            };
        };
     */
    async getTimeOverrides(earliestDate: string) {
        const timeOverrides = await this.db
            .select()
            .from(timeOverwritesTable)
            .where(gte(timeOverwritesTable.date, earliestDate))
            .catch((e) => {
                notifySlack(`<!channel> Failed to fetch time overwrites with error ${e}`);
                return [];
            });

        const idToPointOverrides = timeOverrides.reduce<{
            [source in externalSourceType]: {
                [locationId in string]: {
                    [date in string]: ITimeSlot[];
                }
            }
        }
        >((acc, override) => {
            return {
                ...acc,
                [override.forSource]: {
                    ...acc[override.forSource],
                    [override.locationId]: {
                        ...acc[override.forSource][override.locationId],
                        [override.date]: parseTimeSlots(override.timeString),
                    },
                }
            };
        }, {
            STUDENT_AFFAIRS_WEBSITE: {},
            GRUBHUB: {}
        });
        const weeklyOverrides = await this.db
            .select()
            .from(weeklyTimeOverwritesTable)
            .catch((e) => {
                notifySlack(`<!channel> Failed to fetch weekly time overwrites with error ${e}`);
                return [];
            });
        const idToWeeklyOverrides = weeklyOverrides.reduce<{
            [source in externalSourceType]: { [locationId in string]: { [weekday in number]: ITimeSlot[] } };
        }>((acc, curOverride) => {
            return {
                ...acc,
                [curOverride.forSource]: {
                    ...acc[curOverride.forSource],
                    [curOverride.locationId]: {
                        ...acc[curOverride.forSource][curOverride.locationId],
                        [curOverride.weekday]: parseTimeSlots(curOverride.timeString),
                    },
                }
            };
        }, {
            STUDENT_AFFAIRS_WEBSITE: {},
            GRUBHUB: {}
        });
        return { idToPointOverrides, idToWeeklyOverrides };
    }

    async getRatingsAvgsAndCounts(): Promise<[Record<string, number>, Record<string, number>]> {
        const ratings = await this.db
            .select({
                starRating:
                    // since all ratings are from 0 to 5, the whole part of the average cannot
                    // exceeds one. also we make the decimal digits longer for other consumers
                    sql`cast(${avg(starReviewTable.starRating)} as decimal(4,3))`.mapWith(Number),
                count: count(starReviewTable.id).mapWith(Number),
                locationId: starReviewTable.locationId,
            })
            .from(starReviewTable)
            .groupBy(starReviewTable.locationId);

        const ratingsAvgs = Object.fromEntries(ratings.map((e) => [e.locationId, e.starRating]));
        const ratingsCounts = Object.fromEntries(ratings.map((e) => [e.locationId, e.count]));

        return [ratingsAvgs, ratingsCounts];
    }

    async getEmails(): Promise<{ name: string; email: string }[]> {
        const result = await this.db
            .select({
                name: emailTable.name,
                email: emailTable.email,
            })
            .from(emailTable);

        // Remove 'mailto:' if present
        return result.map((row) => ({
            name: row.name,
            email: row.email.replace(/^mailto:/, ''),
        }));
    }
}

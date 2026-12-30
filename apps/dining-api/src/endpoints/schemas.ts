import { t } from 'elysia';
const TimeRangeSchema = t.Array(t.Object({
    start: t.Number({ examples: [+new Date()] }),
    end: t.Number({ examples: [+new Date()] }),
}));
export const LocationSchema = t.Object({
    times: { ...TimeRangeSchema, description: "canonical set of hours. If the location is linked to the dining website (student affairs), that set of hours is used. Otherwise, it serves grubhub hours. It returns an empty list if there are no available sources" },
    todaysSoups: t.Array(
        t.Object({
            name: t.String(),
            description: t.String(),
        }),
    ),

    todaysSpecials: t.Array(
        t.Object({
            name: t.String(),
            description: t.String(),
        }),
    ),

    name: t.Nullable(t.String({ examples: ['Schatz 🤮'] })),
    location: t.String(),
    ratingsAvg: t.Nullable(t.Number()),
    ratingsCount: t.Number(),
    shortDescription: t.Nullable(t.String()),
    description: t.String(),
    url: t.String(),
    menu: t.Nullable(t.String()),
    coordinateLat: t.Nullable(t.Number()),
    coordinateLng: t.Nullable(t.Number()),
    acceptsOnlineOrders: t.Boolean({ description: "meow? (waiting for something to happen?)" }),

    id: t.String(),
    conceptId: t.Nullable(t.String()),

    // NEW!
    grubhubMealBlockMenuDeepLink: t.Nullable(t.String()),
    grubhubRetailMenuDeepLink: t.Nullable(t.String()),
    grubhubAvailable: t.Boolean({ description: "this one's actually sourced from the GrubHub API, unlike `acceptsOnlineOrders`, which is sourced from the dining website" }),

    timesBySource: t.Object({
        grubhub: t.Nullable(TimeRangeSchema, { description: "can be null if the location does not have a Grubhub source" }),
        studentAffairs: t.Nullable(TimeRangeSchema, { description: "can be null if the location does not have a StudentAffairs source" }),
    }, { description: "provides hours as reported by each source, if available" })
});

export const LocationsSchema = t.Array(LocationSchema);

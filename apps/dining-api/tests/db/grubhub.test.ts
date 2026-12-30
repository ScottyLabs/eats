import { GrubhubSource } from "reloaders/grubhub";
import { dbTest } from "./dbstub";
import { DateTime } from "luxon";
import { getAllLocationsFromDB } from "db/getLocations";
import { addLocationDataToDb, addTimeOverride, addWeeklyTimeOverride } from "db/updateLocation";
import { locationIn, locationOut } from "./iLocationTemplates";
import { parseDate, timeToUnixTimestamp } from "./utils";
import { externalIdToInternalIdTable, locationDataTable } from "db/schema";

const NOW = DateTime.fromObject({ year: 2026, month: 11, day: 1 }, { zone: "America/New_York" }) as DateTime<true>;
dbTest.concurrent("grubhub insertion on non-linked grubhub restaurant gets ignored", async ({ ctx: { db } }) => {

  await new GrubhubSource(db).persistDataToDB([{
    dateToStartInsertingFrom: NOW,
    grubhubMealBlockMenuDeepLink: undefined,
    grubhubRetailMenuDeepLink: "grubhubapp://restaurants/-2134",
    mainId: "-2134",
    timeRanges: [
      {
        year: 2026,
        month: 11,
        day: 2,
        startMinutesFromMidnight: 2,
        endMinutesFromMidnight: 0
      }
    ]
  }])
  expect(await getAllLocationsFromDB(db, NOW)).toHaveLength(0); // no actual pairing exists for this
});
dbTest.concurrent("grubhub insertion on implicitly linked concept id restaurant gets added", async ({ ctx: { db } }) => {

  // leverage the hardcoded '-6448259' -> 110 link
  const id = await addLocationDataToDb(db, { ...locationIn, conceptId: 110 })
  await new GrubhubSource(db).persistDataToDB([{
    dateToStartInsertingFrom: NOW,
    grubhubMealBlockMenuDeepLink: undefined,
    grubhubRetailMenuDeepLink: "grubhubapp://restaurants/-2134",
    mainId: "-6448259",
    timeRanges: [
      {
        year: 2026,
        month: 11,
        day: 2,
        startMinutesFromMidnight: 2,
        endMinutesFromMidnight: 0
      }
    ]
  }])
  expect(await getAllLocationsFromDB(db, NOW)).toEqual([{
    ...locationOut,
    id: id,
    conceptId: "110",
    grubhubAvailable: true,
    grubhubMealBlockMenuDeepLink: null,
    grubhubRetailMenuDeepLink: "grubhubapp://restaurants/-2134",
    times: [], // primary source is dining website, in this case
    timesBySource: {
      grubhub: [{
        start: timeToUnixTimestamp("11/2/26 12:02 AM"),
        end: timeToUnixTimestamp("11/3/26 12:00 AM"),
      }],
      studentAffairs: []
    }

  }]);

});
dbTest.concurrent("grubhub insertion on explicitly linked concept id (aka in the db link table) restaurant gets added", async ({ ctx: { db } }) => {

  const location = (await db.insert(locationDataTable).values({
    name: "grubhub only",
    acceptsOnlineOrders: false,
    description: "description",
    location: "location",
    url: "url",
    id: "3"
  }).returning())[0]!;
  await db.insert(externalIdToInternalIdTable).values({
    externalId: "-6448259",
    internalId: location.id,
    externalIdSource: "GRUBHUB",
  })

  await new GrubhubSource(db).persistDataToDB([{
    dateToStartInsertingFrom: NOW,
    grubhubMealBlockMenuDeepLink: undefined,
    grubhubRetailMenuDeepLink: "grubhubapp://restaurants/-2134",
    mainId: "-6448259",
    timeRanges: [
      {
        year: 2026,
        month: 11,
        day: 2,
        startMinutesFromMidnight: 2,
        endMinutesFromMidnight: 0
      }
    ]
  }])
  expect(await getAllLocationsFromDB(db, NOW)).toMatchObject([{
    name: 'grubhub only',
    location: 'location',
    conceptId: null,
    grubhubAvailable: true,
    grubhubMealBlockMenuDeepLink: null,
    grubhubRetailMenuDeepLink: "grubhubapp://restaurants/-2134",
    times: [{
      start: timeToUnixTimestamp("11/2/26 12:02 AM"),
      end: timeToUnixTimestamp("11/3/26 12:00 AM"),
    }], // primary source is now grubhub times, since there is no concept id source
    timesBySource: {
      grubhub: [{
        start: timeToUnixTimestamp("11/2/26 12:02 AM"),
        end: timeToUnixTimestamp("11/3/26 12:00 AM"),
      }],
      studentAffairs: null
    }

  }]);

});
dbTest.concurrent("grubhub insertion on wrongly linked concept id (aka in the db link table) restaurant does not get added", async ({ ctx: { db } }) => {

  const location = (await db.insert(locationDataTable).values({
    name: "grubhub only",
    acceptsOnlineOrders: false,
    description: "description",
    location: "location",
    url: "url",
    id: "3"
  }).returning())[0]!;
  await db.insert(externalIdToInternalIdTable).values({
    externalId: "-6448259",
    internalId: location.id,
    externalIdSource: "STUDENT_AFFAIRS_WEBSITE", // wrong source
  })

  await new GrubhubSource(db).persistDataToDB([{
    dateToStartInsertingFrom: NOW,
    grubhubMealBlockMenuDeepLink: undefined,
    grubhubRetailMenuDeepLink: "grubhubapp://restaurants/-2134",
    mainId: "-6448259",
    timeRanges: [
      {
        year: 2026,
        month: 11,
        day: 2,
        startMinutesFromMidnight: 2,
        endMinutesFromMidnight: 0
      }
    ]
  }])

  expect(await getAllLocationsFromDB(db, NOW)).toMatchObject([{
    name: 'grubhub only',
    location: 'location',
    conceptId: '-6448259',
    grubhubAvailable: false,
    grubhubMealBlockMenuDeepLink: null,
    grubhubRetailMenuDeepLink: null,
    times: [],
    timesBySource: {
      grubhub: null,
      studentAffairs: [] // the code actually thinks that we have a studentAffairs source available, since there is a linked concept id. change detection to a direct flag (like `grubhubAvailable`) in the future
    }
  }]);
});
dbTest.concurrent("completely blank location", async ({ ctx: { db } }) => {

  const location = (await db.insert(locationDataTable).values({
    name: "N/A",
    acceptsOnlineOrders: false,
    description: "description",
    location: "location",
    url: "url",
    id: "3"
  }).returning())[0]!;

  expect(await getAllLocationsFromDB(db, NOW)).toMatchObject([{
    id: location.id,
    name: 'N/A',
    location: 'location',
    conceptId: null,
    grubhubAvailable: false,
    grubhubMealBlockMenuDeepLink: null,
    grubhubRetailMenuDeepLink: null,
    times: [], // no sources, but we keep this as non-null for backwards compatibility
    timesBySource: {
      grubhub: null,
      studentAffairs: null
    }
  }]);
});

dbTest.concurrent("grubhub location gets added and then goes missing", async ({ ctx: { db } }) => {

  const location = (await db.insert(locationDataTable).values({
    name: "grubhub only",
    acceptsOnlineOrders: false,
    description: "description",
    location: "location",
    url: "url",
    id: "3"
  }).returning())[0]!;
  await db.insert(externalIdToInternalIdTable).values({
    externalId: "-6448259",
    internalId: location.id,
    externalIdSource: "GRUBHUB",
  })

  await new GrubhubSource(db).persistDataToDB([{
    dateToStartInsertingFrom: NOW,
    grubhubMealBlockMenuDeepLink: undefined,
    grubhubRetailMenuDeepLink: "grubhubapp://restaurants/-2134",
    mainId: "-6448259",
    timeRanges: [
      {
        year: 2026,
        month: 11,
        day: 2,
        startMinutesFromMidnight: 2,
        endMinutesFromMidnight: 0
      }
    ]
  }])
  await new GrubhubSource(db).persistDataToDB([]); // gone!
  expect(await getAllLocationsFromDB(db, NOW)).toMatchObject([{
    name: 'grubhub only',
    location: 'location',
    conceptId: null,
    grubhubAvailable: false,
    grubhubMealBlockMenuDeepLink: null,
    grubhubRetailMenuDeepLink: "grubhubapp://restaurants/-2134", // this is still here, just for reference if anything
    times: [],
    timesBySource: {
      grubhub: null,
      studentAffairs: null
    }
  }]);

});

dbTest.concurrent('works on grubhub weekly time overwrites', async ({ ctx: { db } }) => {
  const location = (await db.insert(locationDataTable).values({
    name: "grubhub only",
    acceptsOnlineOrders: false,
    description: "description",
    location: "location",
    url: "url",
    id: "3"
  }).returning())[0]!;
  await db.insert(externalIdToInternalIdTable).values({
    externalId: "-6448259",
    internalId: location.id,
    externalIdSource: "GRUBHUB",
  })
  await new GrubhubSource(db).persistDataToDB([{
    dateToStartInsertingFrom: parseDate("1/1/25"),
    grubhubMealBlockMenuDeepLink: undefined,
    grubhubRetailMenuDeepLink: "grubhubapp://restaurants/-2134",
    mainId: "-6448259",
    timeRanges: [
      {
        year: 2025,
        month: 1,
        day: 1,
        startMinutesFromMidnight: 2,
        endMinutesFromMidnight: 20
      },
      {
        year: 2025,
        month: 1,
        day: 2,
        startMinutesFromMidnight: 2,
        endMinutesFromMidnight: 20
      },
    ]
  }])
  expect(await addWeeklyTimeOverride(db, location.id, 2, '5:00 PM - 2:00 AM', "GRUBHUB")).toBe(true);
  expect(await addWeeklyTimeOverride(db, location.id, 3, '3:00 AM - 4:00 PM', "GRUBHUB")).toBe(true); // 1/1/25 was a Wed

  expect(await getAllLocationsFromDB(db, parseDate('1/1/25'))).toMatchObject([
    {
      timesBySource: {
        grubhub: [
          // previous day
          {
            start: timeToUnixTimestamp('12/31/24 5:00 PM'),
            end: timeToUnixTimestamp('1/1/25 2:00 AM'),
          },
          {
            start: timeToUnixTimestamp('1/1/25 3:00 AM'),
            end: timeToUnixTimestamp('1/1/25 4:00 PM'),
          },
          {
            start: timeToUnixTimestamp('1/2/25 12:02 AM'),
            end: timeToUnixTimestamp('1/2/25 12:20 AM'),
          },
          {
            start: timeToUnixTimestamp('1/7/25 5:00 PM'),
            end: timeToUnixTimestamp('1/8/25 2:00 AM'),
          },

        ],
      },
    }
  ]);
});
dbTest.concurrent('ignored non-grubhub weekly time overwrites', async ({ ctx: { db } }) => {
  const location = (await db.insert(locationDataTable).values({
    name: "grubhub only",
    acceptsOnlineOrders: false,
    description: "description",
    location: "location",
    url: "url",
    id: "3"
  }).returning())[0]!;
  await db.insert(externalIdToInternalIdTable).values({
    externalId: "-6448259",
    internalId: location.id,
    externalIdSource: "GRUBHUB",
  })
  await new GrubhubSource(db).persistDataToDB([{
    dateToStartInsertingFrom: parseDate("1/1/25"),
    grubhubMealBlockMenuDeepLink: undefined,
    grubhubRetailMenuDeepLink: "grubhubapp://restaurants/-2134",
    mainId: "-6448259",
    timeRanges: [
      {
        year: 2025,
        month: 1,
        day: 1,
        startMinutesFromMidnight: 2,
        endMinutesFromMidnight: 20
      },
      {
        year: 2025,
        month: 1,
        day: 2,
        startMinutesFromMidnight: 2,
        endMinutesFromMidnight: 20
      },
    ]
  }])
  expect(await addWeeklyTimeOverride(db, location.id, 2, '5:00 PM - 2:00 AM', "STUDENT_AFFAIRS_WEBSITE")).toBe(true);
  expect(await addWeeklyTimeOverride(db, location.id, 3, '3:00 AM - 4:00 PM', "STUDENT_AFFAIRS_WEBSITE")).toBe(true); // 1/1/25 was a Wed

  expect(await getAllLocationsFromDB(db, parseDate('1/1/25'))).toMatchObject([
    {
      timesBySource: {
        grubhub: [
          {
            start: timeToUnixTimestamp('1/1/25 12:02 AM'),
            end: timeToUnixTimestamp('1/1/25 12:20 AM'),
          },
          {
            start: timeToUnixTimestamp('1/2/25 12:02 AM'),
            end: timeToUnixTimestamp('1/2/25 12:20 AM'),
          },
        ]
      }
    },
  ]);
});
dbTest.concurrent('grubhub + student affair point and weekly time overwrites [chonky integration test]', async ({ ctx: { db } }) => {
  const locationId = await addLocationDataToDb(db, {
    ...locationIn, times: [{

      year: 2025,
      month: 1,
      day: 4,
      startMinutesFromMidnight: 2,
      endMinutesFromMidnight: 20

    }]
  });
  await db.insert(externalIdToInternalIdTable).values({
    externalId: "-6448259",
    internalId: locationId,
    externalIdSource: "GRUBHUB",
  })

  await new GrubhubSource(db).persistDataToDB([{
    dateToStartInsertingFrom: parseDate("1/1/25"),
    grubhubMealBlockMenuDeepLink: undefined,
    grubhubRetailMenuDeepLink: "grubhubapp://restaurants/-2134",
    mainId: "-6448259",
    timeRanges: [
      {
        year: 2025,
        month: 1,
        day: 1,
        startMinutesFromMidnight: 2,
        endMinutesFromMidnight: 20
      },
      {
        year: 2025,
        month: 1,
        day: 2,
        startMinutesFromMidnight: 2,
        endMinutesFromMidnight: 20
      },
    ]
  }])
  expect(await addTimeOverride(db, locationId, '1/1/25', '2:00 AM - 3:00 PM', "GRUBHUB")).toBe(true);
  expect(await addWeeklyTimeOverride(db, locationId, 5, '3:00 AM - 4:00 PM', "GRUBHUB")).toBe(true); // 1/1/25 was a Wed

  expect(await addTimeOverride(db, locationId, '1/1/25', '3:00 AM - 4:00 PM', "STUDENT_AFFAIRS_WEBSITE")).toBe(true);
  expect(await addWeeklyTimeOverride(db, locationId, 4, '5:00 PM - 2:00 AM', "STUDENT_AFFAIRS_WEBSITE")).toBe(true);

  expect(await getAllLocationsFromDB(db, parseDate('1/1/25'))).toMatchObject([
    {
      timesBySource: {
        grubhub: [
          {
            start: timeToUnixTimestamp('1/1/25 2:00 AM'),
            end: timeToUnixTimestamp('1/1/25 3:00 PM'),
          },
          {
            start: timeToUnixTimestamp('1/2/25 12:02 AM'),
            end: timeToUnixTimestamp('1/2/25 12:20 AM'),
          },
          {
            start: timeToUnixTimestamp('1/3/25 3:00 AM'), // from the Friday weekly override
            end: timeToUnixTimestamp('1/3/25 4:00 PM'),
          }
        ],
        studentAffairs: [
          {
            start: timeToUnixTimestamp('1/1/25 3:00 AM'),
            end: timeToUnixTimestamp('1/1/25 4:00 PM'),
          },
          {
            start: timeToUnixTimestamp('1/2/25 5:00 PM'),
            end: timeToUnixTimestamp('1/3/25 2:00 AM'),
          },
          { // from original data
            start: timeToUnixTimestamp('1/4/25 12:02 AM'),
            end: timeToUnixTimestamp('1/4/25 12:20 AM'),
          },
        ]

      },
    }
  ]);
});
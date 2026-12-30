import { DBType } from "db/db";
import { DataSource } from "./interface";
import { getAccessTokenAndUpdateRefreshToken } from "containers/grubhub/token";
import { getAllGrubhubRestaurants, GrubhubRestaurantData } from "scrapers/grubhubScraper";
import { externalIdToInternalIdTable, locationDataTable, timesTable } from "db/schema";
import { and, eq, gte, notInArray } from "drizzle-orm";
import { pad } from "utils/timeUtils";


// this is useful exclusively for the initial bootstrapping of grubhub data. after the mapping is persisted into the db, this is basically useless, except for local dev.
const grubhubIdToConceptId: Record<string, number | undefined> = {
  '-6448259': 110,
  '-9070241': 134,
  '-6012140': 82,
  '-5956286': 138,
  '-5954818': 113,
  '-6012713': 114,
  '-7831768': 178,
  '-5980773': 127,
  '-21754383': undefined, // Manna (dining website does not have this one)
  '-6480127': 173,
  '-6010765': 155,
  '-36028343': 209,
  '-35388610': 208,
  '-35388614': 207,
  '-30615399': 204,
  '-25238561': 115,
  '-24807638': 206,
  '-15379708': 180, // this is the main Scotty's Market one. there's like 3 of them lmao
  '-12461575': 188,
  '-5980830': 92,
  '-10319024': 179,
  '-9061590': 174,
  '-8914187': 95,
  '-6013780': 84,
  '-6011838': 94,
  '-19381681': 202,
  '-15221033': 194,
}
type GrubhubRestaurantDataToPersist = Omit<GrubhubRestaurantData, "name">

export class GrubhubSource implements DataSource {
  db: DBType;
  constructor(db: DBType) {
    this.db = db;
  }
  async reload() {
    const accessToken = await getAccessTokenAndUpdateRefreshToken(this.db);
    const restaurantData = await getAllGrubhubRestaurants(accessToken);
    await this.persistDataToDB(restaurantData);

    console.log("[grubhub] successfully refreshed grubhub data!")
  }

  async persistDataToDB(restaurantData: GrubhubRestaurantDataToPersist[]) {
    const grubhubIds = restaurantData.map(r => r.mainId);
    // these internal ids already exist in the db. we aren't creating anything new here, just figuring out which grubhub locations map to which internal locations
    const grubhubIdToInternalId = await this.getGrubhubIdToInternalIdMap(grubhubIds);
    await this.updateDBWithMissingIdMappings(grubhubIdToInternalId);

    let activeInternalIds: string[] = [];
    for (const restaurant of restaurantData) {
      const internalId = grubhubIdToInternalId[restaurant.mainId];
      if (!internalId) continue;
      await this.updateDBGrubhubInfo(restaurant, internalId);
      activeInternalIds.push(internalId);
    }

    await this.updateNoLongerAvailableGrubhubLocations(activeInternalIds)
  }
  /** 
   * We return a map of grubhubId -> internalId, which we can then use to populate the actual data
   * guaranteed to have all grubhubIds as keys in the returned map, which map to either null or an internal id.
   * We figure out the mapping by first checking the official db mapping (if it exists), defaulting to the grubhub id to concept id map obj above if it doesn't.
   */
  async getGrubhubIdToInternalIdMap(grubhubIds: string[]) {
    const existingMappings = await this.db.select().from(externalIdToInternalIdTable);
    const grubhubIdToInternalId: Record<string, string | null> = Object.fromEntries(
      existingMappings
        .filter(({ externalIdSource }) => externalIdSource === "GRUBHUB")
        .map(({ externalId, internalId }) => ([externalId, internalId])));
    const conceptIdToInternalId: Record<string, string | null> = Object.fromEntries(
      existingMappings
        .filter(({ externalIdSource }) => externalIdSource === "STUDENT_AFFAIRS_WEBSITE")
        .map(({ externalId, internalId }) => ([externalId, internalId])));

    for (const grubhubId of grubhubIds) {
      if (!grubhubIdToInternalId[grubhubId]) {
        // we don't have an existing mapping, so let's try to infer based on grubhubIdToConceptId
        if (grubhubIdToConceptId[grubhubId] !== undefined) {
          const internalId = conceptIdToInternalId[grubhubIdToConceptId[grubhubId]]
          grubhubIdToInternalId[grubhubId] = internalId ?? null;
        } else {
          grubhubIdToInternalId[grubhubId] = null; // no dice, we'll need to manually link this eventually
        }
      }
    }
    return grubhubIdToInternalId;
  }
  /** persists our inferred mappings (if any) to the database */
  async updateDBWithMissingIdMappings(grubhubIdToInternalId: Record<string, string | null>) {
    await this.db.insert(externalIdToInternalIdTable).values(Object.entries(grubhubIdToInternalId).map(([gid, iid]) => ({
      externalId: gid,
      internalId: iid,
      externalIdSource: "GRUBHUB" as const
    }))).onConflictDoNothing({ target: [externalIdToInternalIdTable.externalId, externalIdToInternalIdTable.externalIdSource] });

  }
  async updateDBGrubhubInfo(grubhubData: GrubhubRestaurantDataToPersist, internalId: string) {

    // TODO: is this enough for concurrency safety? (not that it really matters since at most 1 of this is running at any given time)
    await this.db.transaction(async (tx) => {

      await tx.update(locationDataTable).set({
        grubhubAvailable: true,
        grubhubMealBlockMenuDeepLink: grubhubData.grubhubMealBlockMenuDeepLink,
        grubhubRetailMenuDeepLink: grubhubData.grubhubRetailMenuDeepLink
      }).where(eq(locationDataTable.id, internalId));

      await tx
        .delete(timesTable)
        .where(and(
          eq(timesTable.locationId, internalId),
          gte(timesTable.date, grubhubData.dateToStartInsertingFrom.toSQLDate()),
          eq(timesTable.source, "GRUBHUB")));

      if (grubhubData.timeRanges.length) {
        await tx.insert(timesTable).values(
          grubhubData.timeRanges.map((time) => ({
            locationId: internalId,
            date: `${time.year}-${pad(time.month)}-${pad(time.day)}`,
            startTime: time.startMinutesFromMidnight,
            endTime: time.endMinutesFromMidnight,
            source: "GRUBHUB" as const
          })),
        );
      }
    })

  }
  async updateNoLongerAvailableGrubhubLocations(currentInternalIdsWithGrubhub: string[]) {
    await this.db.update(locationDataTable).set({
      grubhubAvailable: false
    }).where(notInArray(locationDataTable.id, currentInternalIdsWithGrubhub))
  }
}
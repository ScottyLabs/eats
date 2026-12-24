import axios from "axios";
import { DBType } from "db/db";
import { grubhubRefreshTokenTable } from "db/schema";
import { desc, min } from "drizzle-orm";
import { getServerDateMaybe, newTimeoutSignal, retry } from "utils/requestUtils";
import { notifySlack } from "utils/slack";
import { z } from "zod/v4";
import { GrubhubEntityZod, GrubhubRestaurantDataZod, GrubhubSingleRestaurantZod } from "./grubhubSchemas";
import { IDate, IFullTimeRange } from "types";
import { DateTime } from "luxon";

// the returned access token is valid for exactly an hour. should be much more than enough time for a single scrape
// can throw
export async function getAccessTokenAndUpdateRefreshToken(db: DBType) {
  const refreshToken = (await db
    .select()
    .from(grubhubRefreshTokenTable)
    .orderBy(desc(grubhubRefreshTokenTable.expiresAt)).limit(1))[0];

  if (refreshToken === undefined || refreshToken.expiresAt.valueOf() < Date.now()) {
    notifySlack(`<!channel> the backend has no live grubhub refresh token set! Cannot pull latest grubhub info :( 
      plz manually add one to the database! (You can obtain a refresh token by looking for the 
      \`__Secure-refresh\` cookie in your grubhub web client (refresh the page if needed) or intercepting the auth/refresh 
      traffic on your mobile device (eg. with Traffic Capture on ios) and extracting the refresh_token from the request payload.
      Unless things have changed since 2026, please use ops+grubhub@scottylabs.org for logging into GrubHub (credentials in Vault)`)
    throw new Error("no refresh token found")
  }

  const grubhubResponse = await retry(() => axios.post("https://api-gtm.grubhub.com/auth/refresh", {
    "refresh_token": refreshToken.tokenValue,
    "scope": "diner",
    "client_id": "ghiphone_Vkuxbs6t0f4SZjTOW42Y52z1itJ7Li0Tw3FEcboT",
    "brand": "GRUBHUB",
    "exclusive_session": false
  }, {
    headers: {
      'Content-Type': 'application/json'
    },
    signal: newTimeoutSignal(10)

  }), (err) => notifySlack("failed to refresh grubhub token! err: " + err), 5, 10 * 1000)
  const { session_handle: newRefreshData } = APITokenRefreshZod.parse(await grubhubResponse.data);
  if (newRefreshData.refresh_token !== refreshToken.tokenValue && newRefreshData.refresh_token_expire_time > refreshToken.expiresAt.valueOf()) {
    console.log(`FOUND NEW GRUBHUB REFRESH TOKEN! Expires at ${new Date(newRefreshData.refresh_token_expire_time)}. inserting into db`);
    await db.insert(grubhubRefreshTokenTable).values({
      tokenValue: newRefreshData.refresh_token,
      expiresAt: new Date(newRefreshData.refresh_token_expire_time),
      refreshedAt: new Date(newRefreshData.refresh_token_created_time)
    })
    console.log("successfully inserted!")
  }
  return newRefreshData.access_token;
}

// fetch ALL data, add corresponding mapper entries in the db, pointing to NULL, and then populate the location grubhub fields and the times. should be it lol


const APITokenRefreshZod = z.object({
  session_handle: z.object({
    access_token: z.string(),
    refresh_token: z.string(),
    refresh_token_created_time: z.number(),
    refresh_token_expire_time: z.number(),
  })
})

// does not yet support pagination, although one page of /v1/topic/content can hold 
// at least 60 restaurants (change your campus affiliation to UCF to see this), 
// so it'll be a long while before we need to support pagination.
export async function getAllGrubhubRestaurants(accessToken: string) {
  getRestaurantHours("2123444", accessToken);

  const response = await retry(() => axios.get("https://api-gtm.grubhub.com/topics-gateway/v1/topic/content", {
    params: {
      location: "POINT(-87.62847138 41.90605545)",
      locationMode: "PICKUP",
      topicId: "dd1de4dc-6a7e-4bb4-bf02-2d37f2c66217", // generic topic that points to whatever campus you're affiliated with (in settings).
      // we've set it to CMU for the ops+grubhub@scottylabs.org account. If the account ever changes, make sure to relink it to CMU!
    },
    signal: newTimeoutSignal(10),
    headers: {
      'User-Agent': 'iPhone owo >_<', // imagine grubhub admin seeing this in their logs xdd
      'Authorization': `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
  }), (err) => notifySlack(`Failed to fetch Grubhub locations with err ${JSON.stringify(err)}`), 5, 10 * 1000)

  const parsedData = GrubhubRestaurantDataZod.parse(response.data);

  if (parsedData.object.data.pagination.total_pages > 1) {
    notifySlack(`<!channel> WARNING! pagination now needs to be implemented on the getAllGrubhubRestaurants method now. Expected 1 page, got ${parsedData.object.data.pagination.total_pages} pages`)
  }


  const restaurants = parsedData.object.data.content;
  for (const restaurant of restaurants) {
    if (restaurant.entity.sub_restaurants.restaurants.length === 0) continue; // skip restaurants that... have no restaurants...
    const restaurantData = await captureGrubhubMetadata(restaurant, accessToken);
    console.log(restaurantData.name, restaurantData.grubhubMealBlockMenuDeepLink, restaurantData.grubhubRetailMenuDeepLink)
  }

  // console.log(parsedData.object.data.content);

}
async function captureGrubhubMetadata(restaurant: z.infer<typeof GrubhubEntityZod>, token: string) {
  let mealBlockMerchantPath: string | undefined;
  let retailMerchantPath: string | undefined;
  const ids: string[] = [];
  for (const subRestaurant of restaurant.entity.sub_restaurants.restaurants) {
    const restaurantName = subRestaurant.name.toLowerCase();
    if (restaurantName.includes("retail")) {
      retailMerchantPath = subRestaurant.restaurant_id;
    } else if (restaurantName.includes("meal block")) {
      mealBlockMerchantPath = subRestaurant.restaurant_id;
    } else {
      notifySlack(`unknown restaurant type found for ${restaurant.entity.name} (${restaurant.entity.restaurant_id}). Type: ${restaurantName}`)
    }
    if (ids.indexOf(subRestaurant.restaurant_id) === -1) {

      ids.push(subRestaurant.restaurant_id);
    }
  }
  const hours = await getRestaurantHoursMultiple(ids, token);
  const GRUBHUB_URL_PREFIX = "grubhubapp://";
  return {
    name: restaurant.entity.name.trim(),
    grubhubMealBlockMenuDeepLink: mealBlockMerchantPath && `${GRUBHUB_URL_PREFIX}${mealBlockMerchantPath}`,
    grubhubRetailMenuDeepLink: retailMerchantPath && `${GRUBHUB_URL_PREFIX}${retailMerchantPath}`,
    timeRanges: hours.allFullTimeRanges,
    dateToStartInsertingFrom: hours.dateToStartInsertingFrom
  }
}
/** CMU restaurants have 2 restaurants tied to each one - one for card and one for meal blocks. their hours may differ, so we'll just get both and merge them */
async function getRestaurantHoursMultiple(restaurantIds: string[], token: string) {
  let anchorDate: DateTime<true> | undefined;
  if (restaurantIds.length === 0) throw new Error("expecting at least 1 restaurant...");
  const allFullTimeRanges: IFullTimeRange[] = [];
  for (const id of restaurantIds) {
    const hours = await getRestaurantHours(id, token);
    if (anchorDate !== undefined && !anchorDate.equals(hours.dateToStartInsertingFrom)) {
      return await getRestaurantHoursMultiple(restaurantIds, token); // retry, this is an extremely rare edge case where our date cutoffs differ between queries. the date cutoff tells us where to start deleting dates in our db, so having mismatching ones spanning queries is a problem.
    }
    anchorDate = hours.dateToStartInsertingFrom;
    allFullTimeRanges.push(...hours.fullTimeRanges);

  }
  return {
    dateToStartInsertingFrom: anchorDate!,
    allFullTimeRanges
  }
}
const PITTSBURGH_TZ = "America/New_York";
async function getRestaurantHours(restaurantId: string, token: string) {

  const response = await retry(() => axios.get(`https://api-gtm.grubhub.com/tapingo/restaurants/v4/${restaurantId}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      'User-Agent': 'iPhone',
      'Accept-Encoding': 'gzip'
    },
    signal: newTimeoutSignal(10)
  }), (err) => notifySlack(`Failed to get specific grubhub restaurant hours! ${restaurantId} ${err}`), 5, 10 * 1000)

  const { restaurant_availability: hours } = GrubhubSingleRestaurantZod.parse(response.data);
  if (JSON.stringify(hours.available_hours) !== JSON.stringify(hours.available_hours_pickup)) {
    notifySlack("<!channel> WARNING! grubhub's reported available hours differ from pickup hours. We're currently defaulting to pickup hours. May need to change now.")
  }

  // in all technicality the hours that grubhub gives you seems to be anchored by week number, not a rolling window. So for all days Mon-Sun of that week, the API gives you the same set of times. namely the times for that week only.
  // we end up parsing this as the *next 7 days*, which may technically be incorrect, but it's slightly better than showing CLOSED on cmueats for the next 6 days every week on Sunday.
  const now = getServerDateMaybe(response).startOf("day");

  const fullTimeRanges = hours.available_hours_pickup.flatMap(range => {
    const dayDelta = (range.day_of_week - now.weekday + 7) % 7; // both weekdays have 1 as Monday (grubhub docs: https://grubhub-developers.zendesk.com/hc/en-us/articles/115004586863-Restaurants, also empirically verified)
    return hoursToFullTimeRanges(range.time_ranges, now.plus({ days: dayDelta }));
  });


  return {
    dateToStartInsertingFrom: now,
    fullTimeRanges
  }

}

/**
 * Parses out the terribly-formatted grubhub API hour data. The time ranges for a day are in UTC but are tied to that specific day.
 * So a start time of 2AM UTC on 11/10 IS NOT 9PM EST 11/9, but rather 9PM EST 11/10. Why? Who knows.
 * 
 * I have made some assumptions about how these ranges are generated. Namely, I'm assuming that grubhub takes the est time 
 * ranges for a day, converts those to utc, and then strips out the date info. This leads to ambiguity in certain DST edge cases. (see `grubhubScraper.test.ts`)
 * 
 * The reverse engineered code from the Android app (see grubhub_week_parsing_reverse_engineered.py) is incredibly janky, in that it
 * anchors every time range (no matter the date) to 12:00AM UTC with TODAY's date. (so depending on today's date, the time range could be interpreted in two different ways, depending on whether or not we're in DST. WOW! so cool) 
 * start and end are just offsets from that anchor date, and then we bring the UTC back to our local timezone, strip the date, and call it a day. 
 * 
 * BUT WAIT, there's more! Because within the same time range array (which can consist of multiple time ranges for that weekday), the anchor date gets incremented by 1 day. see `conversion_base(interval_index)`.
 * There's no way you're telling me this is a correct parsing implementation. By god I am curious what happens the week of DST on the GrubHub app.
 * 
 * 
 * @param timeRangesUTC 
 * @param date all 1-indexed
 * @returns 
 */
export function hoursToFullTimeRanges(
  timeRangesUTC: { start: { hour: number; minute: number; }; end: { hour: number; minute: number; } }[],
  date: IDate): IFullTimeRange[] {

  const startOfDay = DateTime.fromObject({ year: date.year, month: date.month, day: date.day }, { zone: PITTSBURGH_TZ });
  const startOfDayInUTC = startOfDay.toUTC();

  return timeRangesUTC.map<IFullTimeRange>((range) => {
    let minutesToStart = (range.start.hour * 60 + range.start.minute) - (startOfDayInUTC.hour * 60 + startOfDayInUTC.minute);
    if (minutesToStart < 0) minutesToStart += 24 * 60; // we looped around to the next day
    let minutesFromStartToEnd = (range.end.hour * 60 + range.end.minute) - (range.start.hour * 60 + range.start.minute);
    if (minutesFromStartToEnd < 0) minutesFromStartToEnd += 24 * 60;

    // anchor startDateTime to some time since startOfDayInUTC
    const startDateTime = startOfDayInUTC.plus({ minutes: minutesToStart }).setZone(PITTSBURGH_TZ);
    const endDateTime = startDateTime.plus({ minutes: minutesFromStartToEnd });
    if (startDateTime.toISODate() !== startOfDay.toISODate()) throw new Error("invalid start UTC Date! (this can only occur during the start of DST)");


    const startMinutesFromMidnight = startDateTime.hour * 60 + startDateTime.minute;
    const endMinutesFromMidnight = endDateTime.hour * 60 + endDateTime.minute;
    if (startMinutesFromMidnight <= endMinutesFromMidnight && startDateTime.toISODate() !== endDateTime.toISODate()) {
      throw new Error("local ET cannot properly represent the provided UTC interval!")
    }

    return {
      year: date.year, month: date.month, day: date.day,
      startMinutesFromMidnight: startDateTime.hour * 60 + startDateTime.minute,
      endMinutesFromMidnight: endDateTime.hour * 60 + endDateTime.minute,
    }
  })

}
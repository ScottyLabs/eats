import axios from "axios";
import fs from "fs";
import { DateTime } from "luxon";
import { GrubhubSingleRestaurantZod } from "scrapers/grubhubSchemas";
import { IFullTimeRange, IDate } from "types";
import { retry, newTimeoutSignal, getServerDateMaybe } from "utils/requestUtils";
import { notifySlack } from "utils/slack";

const PITTSBURGH_TZ = "America/New_York";


/** CMU restaurants have 2 restaurants tied to each one - one for card and one for meal blocks. their hours may differ, so we'll just get both and merge them */
export async function getRestaurantHoursMultiple(restaurantIds: string[], token: string) {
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
async function getRestaurantHours(restaurantId: string, token: string) {
  // there *is* an alternative endpoint that can take in multiple ids at once. you can trigger it on the mobile app by opening the map view and clicking around, or something.
  // Link: https://api-gtm.grubhub.com/tapingo/restaurants/availability_summaries?ids=-15379708&ids=-19381681&ids=-5954818
  // it only shows the data under some set of conditions (specific type of logged in account, user agent, etc.) that I haven't fully figured out, so I'm going with the more reliable restaurants/v4 endpoint.
  // as far as I know, the above link returns the same time ranges as the endpoint that I'm currently using

  const response = await retry(() => axios.get(`https://api-gtm.grubhub.com/tapingo/restaurants/v4/${restaurantId}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      'User-Agent': 'iPhone',
      'Accept-Encoding': 'gzip'
    },
    signal: newTimeoutSignal(10)
  }), (err) => notifySlack(`Failed to get specific grubhub restaurant hours! ${restaurantId} ${err}`), 5)

  const { restaurant_availability: hours } = GrubhubSingleRestaurantZod.parse(response.data);
  if (JSON.stringify(hours.available_hours) !== JSON.stringify(hours.available_hours_pickup)) {
    notifySlack("<!channel> WARNING! grubhub's reported available hours differ from pickup hours. We're currently defaulting to pickup hours. May need to change now.")
  }

  // in all technicality the hours that grubhub gives you seems to be anchored by week number, not a rolling window. So for all days Mon-Sun of that week, the API gives you the same set of times. namely the times for that week only.
  // we end up parsing this as the *next 7 days*, which may technically be incorrect, but it's slightly better than showing CLOSED on cmueats for the next 6 days every week on Sunday.
  const now = getServerDateMaybe(response).startOf("day");

  const fullTimeRanges = hours.available_hours_pickup.flatMap(range => {
    const actualDay = now.plus({ days: (range.day_of_week - now.weekday + 7) % 7 }) // both are 1-indexed (1 being Monday)

    // our time range is anchored to `now`, even though it really represents the hours for `actualDay`
    return hoursToFullTimeRanges(range.time_ranges, now).map(range => ({ ...range, year: actualDay.year, month: actualDay.month, day: actualDay.day }));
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
 * @param anchorDate all 1-indexed values
 * @returns 
 */
export function hoursToFullTimeRanges(
  timeRangesUTC: { start: { hour: number; minute: number; }; end: { hour: number; minute: number; } }[],
  anchorDate: IDate): IFullTimeRange[] {

  const startOfDay = DateTime.fromObject({ year: anchorDate.year, month: anchorDate.month, day: anchorDate.day }, { zone: PITTSBURGH_TZ });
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
      year: anchorDate.year, month: anchorDate.month, day: anchorDate.day,
      startMinutesFromMidnight: startDateTime.hour * 60 + startDateTime.minute,
      endMinutesFromMidnight: endDateTime.hour * 60 + endDateTime.minute,
    }
  })

}
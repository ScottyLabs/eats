import { IFullTimeRange } from "types";
import { DateTime } from "luxon";
import { hoursToFullTimeRanges } from "../src/containers/grubhub/hours";


test("basic UTC to EST conversions", () => {
  expect(hoursToFullTimeRanges([hourToTimeRange("11:59PM-3:00PM")], parseDate("1/1/26"))).toEqual([
    {
      year: 2026,
      month: 1,
      day: 1,
      startMinutesFromMidnight: 18 * 60 + 59,
      endMinutesFromMidnight: 10 * 60
    }
  ] satisfies IFullTimeRange[]) // UTC-5, currently
  expect(hoursToFullTimeRanges([hourToTimeRange("11:59PM-3:00PM")], parseDate("5/1/26"))).toEqual([
    {
      year: 2026,
      month: 5,
      day: 1,
      startMinutesFromMidnight: 19 * 60 + 59,
      endMinutesFromMidnight: 11 * 60
    }
  ] satisfies IFullTimeRange[]) // UTC-4, currently
  expect(hoursToFullTimeRanges([hourToTimeRange("3:45PM-3:30AM")], parseDate("12/23/26"))).toEqual([
    {
      year: 2026,
      month: 12,
      day: 23,
      startMinutesFromMidnight: 10 * 60 + 45,
      endMinutesFromMidnight: 22 * 60 + 30
    }
  ] satisfies IFullTimeRange[])
  expect(hoursToFullTimeRanges([hourToTimeRange("3:45PM-3:30AM")], parseDate("12/23/26"))).toEqual([
    {
      year: 2026,
      month: 12,
      day: 23,
      startMinutesFromMidnight: 10 * 60 + 45,
      endMinutesFromMidnight: 22 * 60 + 30
    }
  ] satisfies IFullTimeRange[])
  expect(hoursToFullTimeRanges([hourToTimeRange("3:45PM-7:30PM")], parseDate("12/23/26"))).toEqual([
    {
      year: 2026,
      month: 12,
      day: 23,
      startMinutesFromMidnight: 10 * 60 + 45,
      endMinutesFromMidnight: 14 * 60 + 30
    }
  ] satisfies IFullTimeRange[])
  expect(hoursToFullTimeRanges([hourToTimeRange("2:00AM-7:00PM")], parseDate("12/23/26"))).toEqual([
    {
      year: 2026,
      month: 12,
      day: 23,
      startMinutesFromMidnight: 21 * 60,
      endMinutesFromMidnight: 14 * 60
    }
  ] satisfies IFullTimeRange[])

  // multiple!
  expect(hoursToFullTimeRanges([hourToTimeRange("2:00AM-7:00PM"), hourToTimeRange("3:45PM-7:30PM")], parseDate("12/23/26"))).toEqual([
    {
      year: 2026,
      month: 12,
      day: 23,
      startMinutesFromMidnight: 21 * 60,
      endMinutesFromMidnight: 14 * 60
    },
    {
      year: 2026,
      month: 12,
      day: 23,
      startMinutesFromMidnight: 10 * 60 + 45,
      endMinutesFromMidnight: 14 * 60 + 30
    }
  ] satisfies IFullTimeRange[])

})
test("ambiguous utc to est conversion", () => {
  // on Fall Back day (UTC-4 -> UTC-5), the 24hr eastern day is really 25 hours, but the provided utc data can't represent the entire 25 hr interval.
  // more specifically, the ET interval [12AM, 11:59PM] becomes [4AM, 4:59AM (next day)] in UTC time. 
  // So what time would 4:30 AM UTC represent on fall back day? It could either be 12:30 AM (UTC -4) today, or 11:30 PM (UTC -5) today.
  // we just default to the former (why GrubHub must you send data in this form 😭😭😭)

  expect(hoursToFullTimeRanges([hourToTimeRange("4:30AM-7:30AM")], parseDate("11/1/26"))).toEqual([
    {
      year: 2026,
      month: 11,
      day: 1,
      startMinutesFromMidnight: 30,
      endMinutesFromMidnight: 2 * 60 + 30
    }
  ] satisfies IFullTimeRange[])


  // there are TWO possible interpretations of this time as well due to 11/1/26 being a 25-hr day!
  // 1:00 AM (today) -> 1:15 AM (today)
  // 1:00 AM (today) -> 12:15 AM (tomorrow)
  expect(hoursToFullTimeRanges([hourToTimeRange("5:00AM-5:15AM")], parseDate("11/1/26"))).toEqual([
    {
      year: 2026,
      month: 11,
      day: 1,
      startMinutesFromMidnight: 60,
      endMinutesFromMidnight: 60 + 15
    }
  ] satisfies IFullTimeRange[])



  // incredibly janky case that hopefully we won't ever have to deal with in practice
  expect(hoursToFullTimeRanges([hourToTimeRange("5:30AM-6:01AM")], parseDate("11/1/26"))).toEqual([
    {
      year: 2026,
      month: 11,
      day: 1,
      startMinutesFromMidnight: 60 + 30,
      endMinutesFromMidnight: 60 + 1,// false positive carry-over to next day!
    }
  ] satisfies IFullTimeRange[])
})

test("invalid utc to est conversion", () => {
  // on the other side of the coin we have a 23-hr day on Spring Forward. (eg. 3/8/26) This invalidates an hour of UTC time.
  // [12AM,11:59PM] ET -> [5AM,3:59AM next day] UTC (missing [4:00AM, 4:59AM])
  expect(() => hoursToFullTimeRanges([hourToTimeRange("4:30AM-7:30AM")], parseDate("3/8/26"))).toThrow();

  // 1:50 AM -> 2:30 AM (next day), which is unable to be represented in one IFullTimeRange. so we throw
  expect(() => hoursToFullTimeRanges([hourToTimeRange("6:50AM-6:30AM")], parseDate("3/8/26"))).toThrow();

  // same deal, but previous day.
  expect(() => hoursToFullTimeRanges([hourToTimeRange("7:30AM-7:00AM")], parseDate("3/7/26"))).toThrow();
})


function hourToTimeRange(hour: string) {
  const REGEX = /^(\d{1,2}):(\d\d)(AM|PM)-(\d{1,2}):(\d\d)(AM|PM)$/
  const matches = hour.match(REGEX);
  if (matches?.length !== 7) throw new Error("invalid hour string")
  const startHour = (parseInt(matches[1]!) % 12) + (matches[3]! === 'AM' ? 0 : 12);
  const startMinute = parseInt(matches[2]!);
  const endHour = (parseInt(matches[4]!) % 12) + (matches[6]! === 'AM' ? 0 : 12);
  const endMinute = parseInt(matches[5]!);
  if (startMinute >= 60) throw new Error("invalid start time")
  if (endMinute >= 60) throw new Error("invalid end time")
  return {
    start: {
      hour: startHour,
      minute: startMinute
    },
    end: {
      hour: endHour,
      minute: endMinute
    }
  }
}
/**
 *
 * @param date in mm/dd/yy format
 */
function parseDate(date: string) {
  const dateParsed = DateTime.fromFormat(date, 'M/d/yy');
  if (!dateParsed.isValid) throw new Error(`Invalid date string ${date}`);
  return dateParsed;
}
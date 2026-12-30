import { DateTime } from "luxon";

/**
 *
 * @param date in mm/dd/yy format
 */
export function parseDate(date: string) {
  const dateParsed = DateTime.fromFormat(date, 'M/d/yy');
  if (!dateParsed.isValid) throw new Error(`Invalid date string ${date}`);
  return dateParsed;
}
/**
 *
 * @param time ex. 2:00 AM (2:00AM is also fine)
 * @returns minutes since midnight for that time
 */
function _parseTime(time: string) {
  const [_, hour, minute, ampm] = [...(/(\d*)\s*:\s*(\d*)\s*(AM|PM)/i.exec(time) ?? [])];
  if (hour === undefined || minute === undefined || ampm === undefined) throw new Error(`Malformed time ${time}`);
  const hourNum = parseInt(hour);
  const minuteNum = parseInt(minute);
  if (isNaN(hourNum) || isNaN(minuteNum)) throw new Error(`Malformed time ${time}`);
  const minutesSinceMidnight = (hourNum % 12) * 60 + minuteNum + (ampm.toLowerCase() === 'pm' ? 12 * 60 : 0);
  return minutesSinceMidnight;
}
/**
 *
 * @param date ex. 2/3/25
 * @param startTime ex. 2:00 AM
 * @param endTime ex. 2:00 AM (can wrap to next day)
 */
export function parseTime(date: string, startTime: string, endTime: string) {
  const parsedDate = parseDate(date);
  return {
    year: parsedDate.year,
    month: parsedDate.month,
    day: parsedDate.day,
    startMinutesFromMidnight: _parseTime(startTime),
    endMinutesFromMidnight: _parseTime(endTime),
  };
}

/**
 *
 * @param datetime (eg. 1/2/25 11:59 PM)
 * @returns timestamp, when datetime is interpreted in EST
 */
export function timeToUnixTimestamp(datetime: string) {
  const parsedDate = DateTime.fromFormat(datetime, 'M/d/yy h:mm a', {
    zone: 'America/New_York', // important! enforces timezone
  });
  if (!parsedDate.isValid) throw new Error(`Malformed date string ${datetime}`);
  return parsedDate.toMillis();
}
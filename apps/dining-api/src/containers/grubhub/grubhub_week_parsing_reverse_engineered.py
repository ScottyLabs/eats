# pylint: skip-file

# The following python code (GPT reverse-engineered a decompiled version of the latest GrubHub Android apk) shows how the grubhub android app parses the 7-day time ranges
# Hour data is formatted like the following:
"""
[
        {
                "day_of_week": 1,
                "time_ranges": [
                        {
                                "start": {
                                        "hour": 15,
                                        "minute": 45
                                },
                                "end": {
                                        "hour": 3,
                                        "minute": 30
                                }
                        }
                ]
        },
        {
                "day_of_week": 2,
                "time_ranges": [
                        {
                                "start": {
                                        "hour": 15,
                                        "minute": 45
                                },
                                "end": {
                                        "hour": 3,
                                        "minute": 30
                                }
                        }
                ]
        },
        {
                "day_of_week": 3,
                "time_ranges": [
                        {
                                "start": {
                                        "hour": 15,
                                        "minute": 45
                                },
                                "end": {
                                        "hour": 3,
                                        "minute": 30
                                }
                        }
                ]
        },
        {
                "day_of_week": 4,
                "time_ranges": [
                        {
                                "start": {
                                        "hour": 15,
                                        "minute": 45
                                },
                                "end": {
                                        "hour": 19,
                                        "minute": 30
                                }
                        }
                ]
        },
        {
                "day_of_week": 5,
                "time_ranges": []
        },
        {
                "day_of_week": 6,
                "time_ranges": [
                        {
                                "start": {
                                        "hour": 15,
                                        "minute": 45
                                },
                                "end": {
                                        "hour": 3,
                                        "minute": 30
                                }
                        }
                ]
        },
        {
                "day_of_week": 7,
                "time_ranges": [
                        {
                                "start": {
                                        "hour": 15,
                                        "minute": 45
                                },
                                "end": {
                                        "hour": 3,
                                        "minute": 30
                                }
                        }
                ]
        }
]
"""

# NOT USED ANYWHERE, ONLY FOR REFERENCE

DAY_MS = 86_400_000
HOUR_MS = 3_600_000


def weekly_hours(delivery_days, pickup_days, holiday_descriptions):
    # Fixed weekday labels: 1=Monday ... 7=Sunday.
    # These maps are built independently.
    return {
        "delivery": convert_days(delivery_days),
        "pickup": convert_days(pickup_days),
        # Descriptive text only—not interpreted as a closure rule.
        "holiday_descriptions": {
            item.day_of_week: item.description for item in holiday_descriptions
        },
    }


def convert_days(days):
    result = {}

    for day in days:
        # New call for each weekday: interval_index resets to zero.
        result[day.day_of_week] = convert_intervals(day.time_ranges)

    return result


def convert_intervals(time_ranges):
    output_zone = device_default_timezone()

    # Equivalent to the app's Java SimpleDateFormat configuration.
    clock_parser = SimpleDateFormat("HH:mm", locale="US")
    clock_parser.timezone = UTC

    display_formatter = SimpleDateFormat("h:mma", locale="US")
    display_formatter.timezone = output_zone

    output = []

    for interval_index, raw_range in enumerate(time_ranges):
        parsed = parse_range(raw_range, clock_parser)
        base_ms = conversion_base(interval_index)

        if equals_ignore_case(raw_range, "Closed"):
            output.append("Closed")
            continue

        if parsed is None or base_ms is None:
            output.append("Unknown")
            continue

        # Parsed HH:mm values are Date objects anchored to the epoch.
        # Their millisecond values normally act as UTC clock offsets.
        start_ms = base_ms + parsed.start.epoch_milliseconds
        end_ms = base_ms + parsed.end.epoch_milliseconds

        if start_ms >= end_ms:
            # End at/before start: treat it as an overnight interval.
            end_ms += DAY_MS

            # Explicit special case present in the app:
            if not output_zone.in_daylight_time(
                start_ms
            ) and output_zone.in_daylight_time(end_ms):
                end_ms -= HOUR_MS

        output.append(
            display_formatter.format(start_ms) + "-" + display_formatter.format(end_ms)
        )

    return output


def conversion_base(interval_index):
    try:
        # Read TODAY's year/month/day using the device's default calendar
        # and timezone—not the restaurant's timezone or the row's weekday.
        calendar = device_default_calendar()
        calendar.set_time(current_time_provider.now())

        date_text = calendar.year + "-" + calendar.month + "-" + calendar.day

        # Reinterpret those date components as midnight UTC.
        date_parser = SimpleDateFormat("yyyy-MM-dd", locale="US")
        date_parser.timezone = UTC
        today_as_utc_midnight = date_parser.parse(date_text)

        # Fixed 24-hour increments, not timezone-aware calendar addition.
        return today_as_utc_midnight.epoch_milliseconds + interval_index * DAY_MS
    except ParseException:
        return None


def parse_range(raw_range, clock_parser):
    successfully_parsed_parts = []

    for part in raw_range.split("-"):
        try:
            successfully_parsed_parts.append(clock_parser.parse(part.trim()))
        except ParseException:
            pass  # App also logs the parsing error.

    # Actual behavior: exactly TWO successfully parsed parts are required.
    if len(successfully_parsed_parts) != 2:
        return None

    return TimeRange(
        start=successfully_parsed_parts[0], end=successfully_parsed_parts[1]
    )

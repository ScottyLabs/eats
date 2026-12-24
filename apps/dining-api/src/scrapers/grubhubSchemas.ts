import { notifySlack } from "utils/slack";
import { z } from "zod/v4";
export const GrubhubHourRangeRegex = /^(\d\d):(\d\d)-(\d\d):(\d\d)$/;
const GrubhubHoursZod = z.array(z.object({
  day_of_week: z.number(),
  time_ranges: z.array(z.string().transform((str) => {
    const matches = str.match(GrubhubHourRangeRegex);
    if (matches === null || matches.length !== 5) {
      if (str.toLowerCase() !== "closed") {
        notifySlack(`unparsable grubhub time range string found: ${str}`)
      }
      return undefined; // string could be "CLOSED", for instance, which we definitely don't need to parse
    }
    return {
      start: {
        hour: parseInt(matches[1]!),
        minute: parseInt(matches[2]!),
      },
      end: {
        hour: parseInt(matches[3]!),
        minute: parseInt(matches[4]!),
      }
    }

  })).transform(ar => ar.filter(v => v !== undefined))
}));
export const GrubhubEntityZod = z.object({
  entity: z.object({
    restaurant_id: z.string(),
    name: z.string(),
    available_hours: GrubhubHoursZod, // these are just SO off. 
    sub_restaurants: z.object({
      restaurants: z.array(z.object({
        restaurant_id: z.string(),
        name: z.string(),
        merchant_url_path: z.string(),
        available_hours: GrubhubHoursZod,
      }))
    })
  }),
  type: z.literal("RESTAURANT") // only accept entity types of restaurant
})

/** a trimmed version of the actual data returned by grubhub */
export const GrubhubRestaurantDataZod = z.object({
  object: z.object({
    data: z.object({
      content: z.array(GrubhubEntityZod.catch(undefined as never)).transform(entities => entities.filter(e => e !== undefined)),
      pagination: z.object({
        total_pages: z.number()
      })

    })
  })
})

export const GrubhubSingleRestaurantZod = z.object({
  restaurant_availability: z.object({
    available_hours: GrubhubHoursZod,
    available_hours_pickup: GrubhubHoursZod
  })
})

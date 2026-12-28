import axios from "axios";
import { newTimeoutSignal, retry } from "utils/requestUtils";
import { notifySlack } from "utils/slack";
import { z } from "zod/v4";
import { GrubhubEntityZod, GrubhubRestaurantDataZod } from "./grubhubSchemas";
import { IFullTimeRange } from "types";
import { DateTime } from "luxon";
import { getRestaurantHoursMultiple } from "containers/grubhub/hours";

export interface GrubhubRestaurantData {
  mainId: string;
  name: string;
  grubhubMealBlockMenuDeepLink: string | undefined;
  grubhubRetailMenuDeepLink: string | undefined;
  timeRanges: IFullTimeRange[];
  dateToStartInsertingFrom: DateTime<true>;
}

// does not yet support pagination, although one page of /v1/topic/content can hold 
// at least 60 restaurants (change your campus affiliation to UCF to see this), 
// so it'll be a long while before we need to support pagination.
export async function getAllGrubhubRestaurants(accessToken: string) {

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
  const finalData: GrubhubRestaurantData[] = [];
  console.log("[grubhub] Found", restaurants.length, "restaurants on Grubhub!")
  for (const restaurant of restaurants) {
    if (restaurant.entity.sub_restaurants.restaurants.length === 0) continue; // skip restaurants that... have no restaurants...
    const restaurantData = await getAllMetadata(restaurant, accessToken);
    finalData.push(restaurantData)
  }
  console.log("[grubhub] obtained final data!")

  return finalData;
}

/** Returns everything needed to populate the db */
async function getAllMetadata(restaurant: z.infer<typeof GrubhubEntityZod>, token: string): Promise<GrubhubRestaurantData> {
  console.log("[grubhub] gathering all data of restaurant", restaurant.entity.name)
  const deepLinks = getDeepLinks(restaurant);
  const subRestaurantIds = getSubRestaurantIds(restaurant);
  // we don't actually use the time_ranges provided by /topics-gateway, since they've heuristically 
  // never actually matched the actual restaurant opening hours, and the grubhub app doesn't even display them.
  const hours = await getRestaurantHoursMultiple(subRestaurantIds, token);
  return {
    mainId: restaurant.entity.restaurant_id,
    name: restaurant.entity.name.trim(),
    grubhubMealBlockMenuDeepLink: deepLinks.grubhubMealBlockMenuDeepLink,
    grubhubRetailMenuDeepLink: deepLinks.grubhubRetailMenuDeepLink,
    timeRanges: hours.allFullTimeRanges,
    dateToStartInsertingFrom: hours.dateToStartInsertingFrom
  }
}

function getDeepLinks(restaurant: z.infer<typeof GrubhubEntityZod>) {
  const GRUBHUB_URL_PREFIX = "grubhubapp://restaurant/";

  let mealBlockMerchantPath: string | undefined;
  let retailMerchantPath: string | undefined;
  for (const subRestaurant of restaurant.entity.sub_restaurants.restaurants) {
    const restaurantName = subRestaurant.name.toLowerCase();
    if (restaurantName.includes("retail")) {
      retailMerchantPath = subRestaurant.restaurant_id;
    } else if (restaurantName.includes("meal block")) {
      mealBlockMerchantPath = subRestaurant.restaurant_id;
    } else {
      notifySlack(`unknown restaurant type found for ${restaurant.entity.name} (${restaurant.entity.restaurant_id}). Type: ${restaurantName}`)
    }
  }
  return {
    grubhubMealBlockMenuDeepLink: mealBlockMerchantPath && `${GRUBHUB_URL_PREFIX}${mealBlockMerchantPath}`,
    grubhubRetailMenuDeepLink: retailMerchantPath && `${GRUBHUB_URL_PREFIX}${retailMerchantPath}`,

  }
}
function getSubRestaurantIds(restaurant: z.infer<typeof GrubhubEntityZod>) {
  const ids: string[] = [];
  for (const subRestaurant of restaurant.entity.sub_restaurants.restaurants) {
    if (ids.indexOf(subRestaurant.restaurant_id) === -1) ids.push(subRestaurant.restaurant_id);
  }
  return ids;
}
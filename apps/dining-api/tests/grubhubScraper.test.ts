import axios from "axios";
import { getAllGrubhubRestaurants } from "scrapers/grubhubScraper";
import { Mock } from "vitest";
import fs from "fs"
import path from "path";
import { DateTime } from "luxon";

vi.mock('axios', () => {
  return {
    default: {
      post: vi.fn().mockThrow(new Error("HI")),
      get: vi.fn().mockThrow(new Error("HI")),
    },
  };
});

const ACCESS_TOKEN_EXAMPLE = "ACCESS_TOKEN_OWO_12894679";
const NOW = DateTime.fromObject({ year: 2026, month: 11, day: 5, hour: 12, minute: 12 }, { zone: "America/New_York" });
const NOW_AS_STR = NOW.toRFC2822() // format returned from grubhub's api server
test("ok", async () => {
  mockOutAxios({
    onTopicsGatewayQuery: () => getJSONFile("grubhub-responses/all-restaurants.json"),
    onRestaurantQuery: () => getJSONFile("grubhub-responses/single-restaurant.json")
  })
  const data = await getAllGrubhubRestaurants(ACCESS_TOKEN_EXAMPLE);
  expect(data).toHaveLength(27)

  // just a spot check
  expect(data).toContainEqual(expect.objectContaining({
    mainId: '-19381681',
    name: 'Fire & Stone',
    grubhubMealBlockMenuDeepLink: 'grubhubapp://restaurant/-19381834',
    grubhubRetailMenuDeepLink: 'grubhubapp://restaurant/-19381681',
  }))

  for (const restaurant of data) {
    expect(restaurant.dateToStartInsertingFrom.toISO()).toEqual(NOW.startOf("day").toISO());
    // appears twice because we have 2 restaurants (meal block and retail) per restaurants, and we are taking the ranges from both
    expect(restaurant.timeRanges).toEqual([
      {
        year: 2026,
        month: 11,
        day: 9, // the Monday following today (`NOW`)
        startMinutesFromMidnight: 660,
        endMinutesFromMidnight: 945
      },
      {
        year: 2026,
        month: 11,
        day: 9,
        startMinutesFromMidnight: 660,
        endMinutesFromMidnight: 945
      }
    ])

  }

})

test("properly handles errors", async () => {
  mockOutAxios({
    onTopicsGatewayQuery: () => getJSONFile("grubhub-responses/all-restaurants.json"),
    onRestaurantQuery: () => { throw new Error("hi") }
  })

  await expect(() => getAllGrubhubRestaurants(ACCESS_TOKEN_EXAMPLE)).rejects.toThrow();
})
test("properly handles malformed data", async () => {
  mockOutAxios({
    onTopicsGatewayQuery: () => getJSONFile("grubhub-responses/all-restaurants.json"),
    onRestaurantQuery: () => getJSONFile("grubhub-responses/single-restaurant-malformed.json"),
  })

  await expect(() => getAllGrubhubRestaurants(ACCESS_TOKEN_EXAMPLE)).rejects.toThrow();
})

function mockOutAxios({ onTopicsGatewayQuery, onRestaurantQuery }: { onTopicsGatewayQuery: () => any, onRestaurantQuery: () => any }) {
  (axios.get as Mock).mockImplementation((url, { params, headers }) => {
    // make sure the bearer is there
    expect(headers.Authorization).toEqual(`Bearer ${ACCESS_TOKEN_EXAMPLE}`)

    if (url === "https://api-gtm.grubhub.com/topics-gateway/v1/topic/content") {
      expect(params.topicId).toBe("dd1de4dc-6a7e-4bb4-bf02-2d37f2c66217")
      return { data: onTopicsGatewayQuery(), headers: { date: NOW_AS_STR } }
    }

    if (url.match(/^https:\/\/api-gtm.grubhub.com\/tapingo\/restaurants\/v4\/-?[\d]+$/)) {
      return { data: onRestaurantQuery(), headers: { date: NOW_AS_STR } }
    }
    throw new Error("no matching endpoint found!")
  })
}

function getJSONFile(filePath: string) {

  const content = fs.readFileSync(path.resolve(__dirname, filePath), { encoding: "utf-8" });
  return JSON.parse(content);

}
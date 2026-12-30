import { ILocation } from "types";

/** Something that you can get from DiningParser */
export const locationIn: ILocation = {
  name: 'dbTest',
  acceptsOnlineOrders: false,
  conceptId: 1,
  coordinates: { lat: 1, lng: 10 },
  description: 'description',
  today: {
    year: 2025,
    month: 1,
    day: 1,
  },
  times: [],
  location: 'location',
  menu: 'menu',
  shortDescription: 'hi',
  url: 'https://hi.com',
  todaysSoups: [],
  todaysSpecials: [],
};

/** What getAllLocations() returns when `locationIn` has been added to the db 
 * 
 * excluding the `timesBySource` key, because all the tests in `database.test.ts` 
 * need to update timesBySource every time they update `times`, so I just decided 
 * to check for partial equality without `timesBySource` at all
*/
export const locationOut = {
  id: 'DYNAMICALLY GENERATED, replace with real id',
  name: 'dbTest',
  ratingsAvg: null,
  ratingsCount: 0,
  shortDescription: 'hi',
  description: 'description',
  url: 'https://hi.com',
  menu: 'menu',
  location: 'location',
  coordinateLat: 1,
  coordinateLng: 10,
  acceptsOnlineOrders: false,
  grubhubAvailable: false,
  grubhubMealBlockMenuDeepLink: null,
  grubhubRetailMenuDeepLink: null,
  times: [],
  todaysSoups: [],
  todaysSpecials: [],
  conceptId: '1',
  reportCount: 0,
};

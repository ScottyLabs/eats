/* eslint-disable @typescript-eslint/naming-convention */

import { CardViewPreference } from '../util/storage';

/** Note that everything being exported here is readonly */

export type RecursiveReadonly<T> = T extends object
    ? {
          readonly [P in keyof T]: RecursiveReadonly<T[P]>;
      }
    : T;

/**
 * UNIX timestamps here. nothing special.
 */
export interface ITimeRange {
    readonly start: number;
    readonly end: number;
}

/**
 * We expect this to be sorted (by start time). bounds are inclusive and non-overlapping.
 */
export type ITimeRangeList = ITimeRange[];

interface ISpecial {
    name: string;
    description: string;
}

// Ordered by priority - affects how tiles are displayed in the grid (first to last)
export enum LocationState {
    OPEN,
    CLOSES_SOON,
    OPENS_SOON,
    CLOSED,
    CLOSED_LONG_TERM,
}

export interface ILocation_FromAPI {
    /** unique identifier for this location */
    id: string;
    name: string;
    ratingsAvg: number | null;
    ratingsCount: number;
    shortDescription: string | null;
    description: string;
    url: string;
    /** Menu link */
    menu: string | null;
    location: string;
    coordinateLat: number | null;
    coordinateLng: number | null;
    acceptsOnlineOrders: boolean;
    times: ITimeRange[];
    todaysSpecials: ISpecial[];
    todaysSoups: ISpecial[];
    /** The id provided on the dining services website */
    conceptId: string | null;
}
export interface IStatusMessage {
    shortStatus: [string, string];
    longStatus: string;
}
// All of the following are extended from the base API type

// 'closedLongTerm' here refers to closed for the next 7 days (no timeslots available)
interface ILocation_TimeStatusData_Base {
    /** No forseeable opening times after *now* */
    closedLongTerm: boolean;
    statusMsg: IStatusMessage;
    locationState: LocationState;
}
interface ILocation_TimeStateData_NotPermanentlyClosed extends ILocation_TimeStatusData_Base {
    closedLongTerm: false;
    isOpen: boolean;
    minutesUntil: number;
    changesSoon: boolean;
    locationState: Exclude<LocationState, LocationState.CLOSED_LONG_TERM>;
}
interface ILocation_TimeStatusData_PermanentlyClosed extends ILocation_TimeStatusData_Base {
    closedLongTerm: true;
    locationState: LocationState.CLOSED_LONG_TERM;
}

export type ILocation_TimeStatusData =
    | ILocation_TimeStateData_NotPermanentlyClosed
    | ILocation_TimeStatusData_PermanentlyClosed;

/** Extra data derived from a single location */
export type ILocation_ExtraData = ILocation_TimeStatusData & {
    cardViewPreference: CardViewPreference;
    /** Distance from the user's coordinates to this location in meters */
    distanceFromUserMeters: number | null;
};

/** we'll typically pass this into components for efficient look-up of extra data (like time until close) */
export type ILocation_ExtraData_Map = {
    [id: number]: ILocation_ExtraData;
};

/** once we combine extraDataMap with our base api data */
export type ILocation_Full = ILocation_FromAPI & ILocation_ExtraData;

export type IMikuCardData = {
    id?: undefined;
    title: string;
    artist: string;
    image: string;
    songUrl: string;
};

import axios, { AxiosResponse } from 'axios';
import { notifySlack } from './slack';
import { env } from 'env';
import { DateTime } from 'luxon';
const wait = (ms: number) => {
    return new Promise((re) => setTimeout(re, ms));
};
/**
 *
 * @param url
 * @param retriesLeft
 * @returns the serverDate returned is in EST time, since that's the timezone that the dining server operates in (ex. at midnight est, the 7-day times shift to the next day.)
 */
export async function getHTMLResponseFromDiningSite(url: URL) {

    if (!env.IN_TEST_MODE) console.log(`Scraping ${url}`);
    // in 15-150 you call this a thunk. lmao
    const response = await retry(
        async () => await axios.get(url.toString(), { signal: newTimeoutSignal(10) }),
        (err) => notifySlack(`Error scraping ${url}\n${err.stack}`),
        5, env.AXIOS_RETRY_INTERVAL_MS);

    if (!env.IN_TEST_MODE)
        console.log({
            message: `Scraped ${url}`,
            html: response.data,
            url: url.toString(),
        });


    return {
        body: response.data,
        serverDate: getServerDateMaybe(response) // we use the year part of the date when parsing our timestamps, since apps.studentaffairs.cmu.edu/dining doesn't actually provide the year.
    };

}

/** reads from response.headers.date */
export function getServerDateMaybe(response: AxiosResponse) {
    const attemptedParsedDate = DateTime.fromRFC2822(response.headers.date).setZone('America/New_York');
    if (!attemptedParsedDate.isValid) {
        notifySlack(
            `<!channel> Ran into unparseable date response header! url: ${response.config.url} response headers: ${response.headers.date}`,
        );
    }
    return attemptedParsedDate.isValid
        ? attemptedParsedDate
        : DateTime.local({ zone: 'America/New_York' }) // date should always be valid, but we're doing a fallback here just in case
}

/** returns an abort controller signal that aborts in `timeoutSeconds`. */
export function newTimeoutSignal(timeoutSeconds: number) {
    const controller = new AbortController();
    setTimeout(() => {
        controller.abort();
    }, timeoutSeconds * 1000); // request timeout
    return controller.signal;
}

/** retries as many times as needed, throws the last error if the retry attempt limit has been exhausted */
export async function retry<T>(func: () => Promise<T>, onFailure: (err: any) => any, retries: number, waitMs: number) {
    while (retries--) {
        try {
            return await func();
        } catch (err) {
            onFailure(err);
            if (retries === 0) {
                throw err;
            }
            await wait(waitMs)
        }
    }
    throw new Error("unreachable")

}
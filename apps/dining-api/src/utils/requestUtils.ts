import axios from 'axios';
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
export async function getHTMLResponse(url: URL) {

    if (!env.IN_TEST_MODE) console.log(`Scraping ${url}`);
    // in 150 you call this a thunk. lmao
    const response = await retry(
        () => axios.get(url.toString()),
        (err) => notifySlack(`Error scraping ${url}\n${err.stack}`),
        5, env.AXIOS_RETRY_INTERVAL_MS);

    if (!env.IN_TEST_MODE)
        console.log({
            message: `Scraped ${url}`,
            html: response.data,
            url: url.toString(),
        });

    const attemptedParsedDate = DateTime.fromRFC2822(response.headers.date).setZone('America/New_York');
    if (!attemptedParsedDate.isValid) {
        notifySlack(
            `<!channel> Ran into unparseable date response header! url: ${url} response headers: ${response.headers.date}`,
        );
    }
    return {
        body: response.data,
        serverDate: attemptedParsedDate.isValid // we use the year part of the date when parsing our timestamps, since apps.studentaffairs.cmu.edu/dining doesn't actually provide the year. (unironically we could also just reverse-engineer the year based on the date + weekday.)
            ? attemptedParsedDate
            : (DateTime.now().setZone('America/New_York') as DateTime<true>), // date should always be valid...
    };

}

// retries as many times as needed, throws the last error if the retry attempt limit has been exhausted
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
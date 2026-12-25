
import axios from "axios";
import { DBType } from "db/db";
import { grubhubRefreshTokenTable } from "db/schema";
import { desc } from "drizzle-orm";
import { retry, newTimeoutSignal } from "utils/requestUtils";
import { notifySlack } from "utils/slack";
import { z } from "zod/v4";

/** can throw 
 * 
 * the returned access token is valid for exactly an hour. should be much more than enough time for a single scrape
*/
export async function getAccessTokenAndUpdateRefreshToken(db: DBType) {
  const refreshToken = (await db
    .select()
    .from(grubhubRefreshTokenTable)
    .orderBy(desc(grubhubRefreshTokenTable.expiresAt)).limit(1))[0];

  if (refreshToken === undefined || refreshToken.expiresAt.valueOf() < Date.now()) {
    notifySlack(`<!channel> the backend has no live grubhub refresh token set! Cannot pull latest grubhub info :( 
      plz manually add one to the database! (You can obtain a refresh token by looking for the 
      \`__Secure-refresh\` cookie in your grubhub web client (refresh the page if needed) or intercepting the auth/refresh 
      traffic on your mobile device (eg. with Traffic Capture on ios) and extracting the refresh_token from the request payload.
      Unless things have changed since 2026, please use ops+grubhub@scottylabs.org for logging into GrubHub (credentials in Vault)`)
    throw new Error("no refresh token found")
  }

  const grubhubResponse = await retry(() => axios.post("https://api-gtm.grubhub.com/auth/refresh", {
    "refresh_token": refreshToken.tokenValue,
    "scope": "diner",
    "client_id": "ghiphone_Vkuxbs6t0f4SZjTOW42Y52z1itJ7Li0Tw3FEcboT",
    "brand": "GRUBHUB",
    "exclusive_session": false
  }, {
    headers: {
      'Content-Type': 'application/json'
    },
    signal: newTimeoutSignal(10)

  }), (err) => notifySlack("failed to refresh grubhub token! err: " + err), 5, 10 * 1000)
  const { session_handle: newRefreshData } = APITokenRefreshZod.parse(await grubhubResponse.data);
  if (newRefreshData.refresh_token !== refreshToken.tokenValue && newRefreshData.refresh_token_expire_time > refreshToken.expiresAt.valueOf()) {
    console.log(`FOUND NEW GRUBHUB REFRESH TOKEN! Expires at ${new Date(newRefreshData.refresh_token_expire_time)}. inserting into db`);
    await db.insert(grubhubRefreshTokenTable).values({
      tokenValue: newRefreshData.refresh_token,
      expiresAt: new Date(newRefreshData.refresh_token_expire_time),
      refreshedAt: new Date(newRefreshData.refresh_token_created_time)
    })
    console.log("successfully inserted!")
  }
  return newRefreshData.access_token;
}


const APITokenRefreshZod = z.object({
  session_handle: z.object({
    access_token: z.string(),
    refresh_token: z.string(),
    refresh_token_created_time: z.number(),
    refresh_token_expire_time: z.number(),
  })
})

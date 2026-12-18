import { DBType } from "db/db";
import { grubhubRefreshTokenTable } from "db/schema";
import { desc } from "drizzle-orm";
import { retry } from "utils/requestUtils";
import { notifySlack } from "utils/slack";
import { z } from "zod/v4";


export async function getAccessTokenAndUpdateRefreshToken(db: DBType) {
  const refreshToken = await db
    .select()
    .from(grubhubRefreshTokenTable)
    .orderBy(desc(grubhubRefreshTokenTable.expiresAt)).limit(1);

  if (refreshToken.length === 0 || new Date(refreshToken[0]!.expiresAt).valueOf() < Date.now()) {
    notifySlack(`backend has no live grubhub refresh token set! Cannot pull latest grubhub info :( 
      plz manually add one to the database! (You can obtain a refresh token by looking for the 
      \`__Secure-refresh\` cookie in your grubhub web client (refresh the page if needed) or intercepting the auth/refresh 
      traffic on your mobile device. (eg. with Traffic Capture on ios)`)
    return undefined;
  }

  const grubhubResponse = await retry(() => fetch("https://api-gtm.grubhub.com/auth/refresh", {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      "refresh_token": refreshToken[0]!.tokenValue,
      "scope": "diner",
      "client_id": "ghiphone_Vkuxbs6t0f4SZjTOW42Y52z1itJ7Li0Tw3FEcboT",
      "brand": "GRUBHUB",
      "exclusive_session": false
    }
    )
  }), (err) => notifySlack("failed to refresh grubhub token! err: " + err.trace), 5, 10 * 1000)
  const json = await grubhubResponse.json();
  // const session = json.
  console.log(json);
}

// fetch ALL data, add corresponding mapper entries in the db, pointing to NULL, and then populate the location grubhub fields and the times. should be it lol


const APITokenRefreshZod = z.object({
  session_handle: z.object({
    access_token: z.string(),
    refresh_token_expire_time: z.number()
  })
})
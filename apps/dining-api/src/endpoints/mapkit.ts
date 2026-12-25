import jwt from 'jsonwebtoken';
import Elysia, { status, t } from 'elysia';
import { env } from 'env';
import { mapkitOrigins } from 'utils/mapkit';

function isAllowedOrigin(origin: string | null): boolean {
    if (origin === null) return true; // non-browser clients do not send Origin
    if (!URL.canParse(origin)) return false;
    const allowed = mapkitOrigins(env.MAPKIT_ALLOWED_ORIGINS, env.APP_URL).split(',');
    return allowed.includes(new URL(origin).origin);
}

export function signMapkitToken(iat: number): string {
    const payload = {
        iat,
        exp: iat + env.MAPKIT_JS_TTL,
        iss: env.MAPKIT_JS_TEAM_ID,
        origin: mapkitOrigins(env.MAPKIT_ALLOWED_ORIGINS, env.APP_URL),
    };
    const auth_key = Buffer.from(env.MAPKIT_JS_AUTH_KEY, 'base64').toString();
    const header = {
        typ: 'JWT',
        alg: 'ES256',
        kid: env.MAPKIT_JS_KEY_ID,
    };

    const token = jwt.sign(payload, auth_key, { header });
    return token;
}

export const mapkitEndpoints = new Elysia().onStart(() => {
    console.warn(`MapKit tokens are valid for: ${mapkitOrigins(env.MAPKIT_ALLOWED_ORIGINS, env.APP_URL)}`);
});

mapkitEndpoints.get(
    '/mapkit-token',
    ({ request }) => {
        if (!isAllowedOrigin(request.headers.get('origin'))) {
            return status(403, 'Origin is not allowed to request a MapKit token');
        }
        const iat = Math.floor(Date.now() / 1000);
        return { token: signMapkitToken(iat) };
    },
    {
        response: {
            200: t.Object({ token: t.String() }),
            403: t.String(),
        },
        detail: {
            description: 'Return a short-lived MapKit JWT scoped to MAPKIT_ALLOWED_ORIGINS for the frontend.',
        },
    },
);

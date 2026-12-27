import { generateKeyPairSync } from 'node:crypto';
import jwt, { JwtPayload } from 'jsonwebtoken';
import { mapkitEndpoints, signMapkitToken } from 'endpoints/mapkit';
import { env } from 'env';
import { mapkitOrigins, siteOrigin } from 'utils/mapkit';

describe('mapkit token origins', () => {
    test('a kennel API host maps to the site deployed next to it', () => {
        expect(siteOrigin('https://eats-api-pr-42.scottylabs.net')).toBe('https://eats-web-pr-42.scottylabs.net');
        expect(siteOrigin('https://eats-api-main.scottylabs.net')).toBe('https://eats-web-main.scottylabs.net');
    });
    test('custom domains and local URLs have no derived site', () => {
        expect(siteOrigin('https://api.cmueats.com')).toBe(undefined);
        expect(siteOrigin('http://localhost:5010')).toBe(undefined);
        expect(siteOrigin('not a url')).toBe(undefined);
        expect(siteOrigin(undefined)).toBe(undefined);
    });
    test('allowed origins are normalized and combined with the site', () => {
        expect(
            mapkitOrigins('https://cmueats.com, http://localhost:5173/', 'https://eats-api-staging.scottylabs.net'),
        ).toBe('https://cmueats.com,http://localhost:5173,https://eats-web-staging.scottylabs.net');
        expect(mapkitOrigins('', 'http://localhost:5010')).toBe('');
    });
});

describe('mapkit token signing', () => {
    const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    const privatePem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
    const publicPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
    const originalEnv = { ...env };

    beforeEach(() => {
        env.MAPKIT_JS_TEAM_ID = '4Y39FMA838';
        env.MAPKIT_JS_KEY_ID = 'WZ9QVAGR4F';
        env.MAPKIT_JS_AUTH_KEY = Buffer.from(privatePem).toString('base64');
        env.MAPKIT_JS_TTL = 3600;
        env.MAPKIT_ALLOWED_ORIGINS = 'https://cmueats.com';
        env.APP_URL = 'https://eats-api-pr-866.scottylabs.net';
    });
    afterEach(() => {
        Object.assign(env, originalEnv);
    });

    test('tokens are signed with the mapkit key and allow the configured origins', () => {
        const iat = Math.floor(Date.now() / 1000);
        const token = signMapkitToken(iat);
        const decoded = jwt.decode(token, { complete: true }) as { header: JwtPayload; payload: JwtPayload };

        expect(decoded.header).toMatchObject({ typ: 'JWT', alg: 'ES256', kid: 'WZ9QVAGR4F' });
        expect(decoded.payload).toMatchObject({
            iat,
            exp: iat + 3600,
            iss: '4Y39FMA838',
            origin: 'https://cmueats.com,https://eats-web-pr-866.scottylabs.net',
        });
        expect(jwt.verify(token, publicPem, { algorithms: ['ES256'] })).toMatchObject({ iss: '4Y39FMA838' });
    });

    test('the endpoint returns a freshly signed token', async () => {
        const before = Math.floor(Date.now() / 1000);
        const response = await mapkitEndpoints.handle(new Request('http://localhost/mapkit-token'));

        expect(response.status).toBe(200);
        const { token } = (await response.json()) as { token: string };
        const payload = jwt.verify(token, publicPem, { algorithms: ['ES256'] }) as JwtPayload;
        expect(payload.iat).toBeGreaterThanOrEqual(before);
        expect(payload.exp).toBe(payload.iat! + 3600);
    });

    test('the endpoint rejects requests from origins that are not allowed', async () => {
        const response = await mapkitEndpoints.handle(
            new Request('http://localhost/mapkit-token', { headers: { origin: 'https://evil.example' } }),
        );
        expect(response.status).toBe(403);
        expect(await response.text()).toBe('Origin is not allowed to request a MapKit token');
    });

    test('the endpoint allows requests from configured origins and the derived site origin', async () => {
        for (const origin of ['https://cmueats.com', 'https://eats-web-pr-866.scottylabs.net']) {
            const response = await mapkitEndpoints.handle(
                new Request('http://localhost/mapkit-token', { headers: { origin } }),
            );
            expect(response.status).toBe(200);
        }
    });
});

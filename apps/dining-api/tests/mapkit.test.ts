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

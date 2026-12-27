/**
 * The web site deployed next to this API. Kennel serves each target at {project}-{target}-{branch}.scottylabs.net,
 * so the API at eats-api-<branch> belongs to the site at eats-web-<branch> (custom domains go in MAPKIT_ALLOWED_ORIGINS)
 */
export function siteOrigin(appUrl: string | undefined): string | undefined {
    if (appUrl === undefined || !URL.canParse(appUrl)) return undefined;
    const url = new URL(appUrl);
    if (!/^eats-api-.+\.scottylabs\.net$/.test(url.hostname)) return undefined;
    url.hostname = url.hostname.replace(/^eats-api-/, 'eats-web-');
    return url.origin;
}

export function mapkitOrigins(allowedOrigins: string, appUrl: string | undefined): string {
    const origins = [...allowedOrigins.split(','), siteOrigin(appUrl) ?? '']
        .map((value) => value.trim())
        .filter((value) => /^https?:\/\//.test(value))
        .map((value) => new URL(value).origin);

    return [...new Set(origins)].join(',');
}

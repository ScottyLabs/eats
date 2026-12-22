import { z } from 'zod';

const envSchema = z.object({
    PUBLIC_API_URL: z
        .url()
        .transform((url) => {
            const urlObj = new URL(url);
            return `${urlObj.protocol}//${urlObj.host}`;
        })
        .or(z.literal('local'))
        .default('https://eats-api-staging.scottylabs.net'),
    PUBLIC_POSTHOG_KEY: z.string().optional(),
    PUBLIC_POSTHOG_HOST: z.string().optional(),
});

/**
 * Kennel serves each target at {project}-{target}-{branch}.scottylabs.net, so the site at eats-web-<branch>
 * (including PR previews) talks to the API at eats-api-<branch>
 */
function kennelApiUrl(): string | undefined {
    const { protocol, hostname } = window.location;
    const match = /^eats-web-(.+\.scottylabs\.net)$/.exec(hostname);
    return match === null ? undefined : `${protocol}//eats-api-${match[1]}`;
}

// kennel serves the PUBLIC_* values from secretspec.toml here (public/_kennel/env.json is the local copy)
const response = await fetch('/_kennel/env.json');
const runtimeEnv = (await response.json()) as Record<string, string | undefined>;
const env = envSchema.parse({
    ...runtimeEnv,
    // VITE_API_URL comes from the root .env, so it is only set for local development.
    // PUBLIC_API_URL covers the custom domain (cmueats.com -> api.cmueats.com)
    PUBLIC_API_URL: import.meta.env.VITE_API_URL || kennelApiUrl() || runtimeEnv.PUBLIC_API_URL,
});
export default env;

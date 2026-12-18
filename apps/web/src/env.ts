import { z } from 'zod';

const envSchema = z.object({
    PUBLIC_API_URL: z
        .url()
        .transform((url) => {
            const urlObj = new URL(url);
            return `${urlObj.protocol}//${urlObj.host}`;
        })
        .or(z.literal('local'))
        .default(''),
    PUBLIC_POSTHOG_KEY: z.string().optional(),
    PUBLIC_POSTHOG_HOST: z.string().optional(),
});

// kennel serves the PUBLIC_* values from secretspec.toml here (public/_kennel/env.json is the local copy)
const response = await fetch('/_kennel/env.json');
const runtimeEnv = (await response.json()) as Record<string, string | undefined>;
// VITE_API_URL comes from the root .env, so it is only set for local development
const env = envSchema.parse({
    ...runtimeEnv,
    PUBLIC_API_URL: import.meta.env.VITE_API_URL || runtimeEnv.PUBLIC_API_URL,
});
export default env;

// Bundles the API into a self-contained dist/ (main.js + migrations), so it runs with only node installed
import { build } from 'esbuild';
import { cp, rm } from 'node:fs/promises';

await rm('dist', { recursive: true, force: true });
await build({
    entryPoints: ['src/main.ts'],
    outfile: 'dist/main.js',
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node24',
    sourcemap: true,
    // optional native binding that pg only loads on demand
    external: ['pg-native'],
    // bundled CommonJS dependencies still call require()
    banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
    logLevel: 'info',
});
await cp('drizzle', 'dist/drizzle', { recursive: true });

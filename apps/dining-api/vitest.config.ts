import { defineConfig } from 'vitest/config';

export default defineConfig({
    resolve: {
        tsconfigPaths: true,
    },
    test: {
        projects: ['./tests/db/vitest.config.ts',
            {
                test: {
                    name: "unit tests",
                    include: ["./tests/*.test.ts"],
                }
            }
        ],
        globals: true,
        setupFiles: './tests/setup.ts',
        coverage: {
            provider: 'v8',
            reporter: ['text', 'json-summary', 'json'],
        },
    },
});

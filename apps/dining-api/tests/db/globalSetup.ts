import { PostgreSqlContainer } from "@testcontainers/postgresql";
import type { TestProject } from "vitest/node"


export default async function setup(project: TestProject) {

  const templateDatabaseName = "test_template";
  const container = await new PostgreSqlContainer('postgres:17.5')
    .withDatabase(templateDatabaseName)
    .withCopyDirectoriesToContainer([
      {
        source: `${__dirname}/../../drizzle`,
        target: '/docker-entrypoint-initdb.d',
      },
    ])
    .start();
  const adminUrl = new URL(container.getConnectionUri());
  adminUrl.pathname = '/postgres'
  project.provide('postgres', {
    connectionURL: adminUrl.toString(),
    templateDatabaseName
  })

  return async () => {
    await container.stop();
  }


}

declare module 'vitest' {
  export interface ProvidedContext {
    postgres: {
      connectionURL: string;
      templateDatabaseName: string;
    }
  }
}
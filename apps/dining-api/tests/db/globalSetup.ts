import { PostgreSqlContainer } from "@testcontainers/postgresql";
import type { TestProject } from "vitest/node"

export default async function setup(project: TestProject) {

  const templateDatabaseName = "test_template";
  console.log("creating postgres container...");

  const container = await new PostgreSqlContainer('postgres:19')
    .withDatabase(templateDatabaseName)
    .withCopyDirectoriesToContainer([
      {
        source: `${__dirname}/../../drizzle`,
        target: '/docker-entrypoint-initdb.d',
      },
    ])
    .start();
  console.log("postgres container created!");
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
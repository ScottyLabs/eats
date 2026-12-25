import { env } from "env";
import { wait } from "utils/generic";
import { notifySlack } from "utils/slack";

export interface DataSource {
  /** allowed to throw if something goes wrong during the fetch */
  reload(): Promise<void>;
}
export class Reloader {
  intervalMs: number;
  dataSource: DataSource
  constructor(dataSource: DataSource, intervalMs: number) {
    this.intervalMs = intervalMs;
    this.dataSource = dataSource;
  }
  async kickoffInfiniteLoop() {
    if (env.DEV_DONT_FETCH) return;
    while (true) {
      const waiter = wait(this.intervalMs);
      const scraper = this.dataSource.reload().catch((er) => `Error in reload process: ${notifySlack(String(er))}\n${er.stack}`);
      await Promise.all([waiter, scraper]);
    }
  }
}
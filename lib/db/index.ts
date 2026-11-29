import "server-only";
import { serverEnv } from "@/lib/env";
import { createDb, type Db } from "./client";
import * as schema from "./schema";

let instance: Db | undefined;

/** Lazily created so importing this module never requires DATABASE_URL at build time. */
export function db(): Db {
  instance ??= createDb(serverEnv().DATABASE_URL);
  return instance;
}

export { schema };
export type { Db };

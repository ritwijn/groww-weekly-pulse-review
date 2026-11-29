import "server-only";
import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { serverEnv } from "@/lib/env";
import * as schema from "./schema";

type Db = ReturnType<typeof createDb>;

function createDb() {
  return drizzle(neon(serverEnv().DATABASE_URL), { schema });
}

let instance: Db | undefined;

/** Lazily created so importing this module never requires DATABASE_URL at build time. */
export function db(): Db {
  instance ??= createDb();
  return instance;
}

export { schema };

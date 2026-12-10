import "server-only";

import { readFileSync } from "node:fs";
import path from "node:path";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "@/lib/db/schema";

export type DatabaseMode = "neon" | "local" | "unconfigured";

export class DatabaseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DatabaseError";
  }
}

export function databaseMode(): DatabaseMode {
  if (process.env.DATABASE_URL) return "neon";
  if (process.env.VERCEL) return "unconfigured";
  return "local";
}

type Database = ReturnType<typeof drizzlePg<typeof schema>>;

const globalStore = globalThis as unknown as { rotaDb?: Promise<Database> };

function loadSql(): string {
  return readFileSync(path.join(process.cwd(), "drizzle", "init.sql"), "utf8");
}

async function openDatabase(): Promise<Database> {
  const mode = databaseMode();
  if (mode === "unconfigured") {
    throw new DatabaseError(
      "DATABASE_URL is not set. Add the Neon connection string before this deployment can store staff or rotas.",
    );
  }

  if (mode === "neon") {
    const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 5 });
    if (process.env.VERCEL) {
      const { attachDatabasePool } = await import("@vercel/functions");
      attachDatabasePool(pool);
    }
    const database = drizzlePg(pool, { schema });
    await pool.query(loadSql());
    return database;
  }

  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const directory = path.join(process.cwd(), "data", "pglite");
  const client = new PGlite(directory);
  await client.waitReady;
  await client.exec(loadSql());
  return drizzle(client, { schema }) as unknown as Database;
}

export function getDatabase(): Promise<Database> {
  if (!globalStore.rotaDb) {
    globalStore.rotaDb = openDatabase().catch((error: unknown) => {
      globalStore.rotaDb = undefined;
      if (error instanceof DatabaseError) throw error;
      const message = error instanceof Error ? error.message : "Unknown database error";
      throw new DatabaseError(message);
    });
  }
  return globalStore.rotaDb;
}

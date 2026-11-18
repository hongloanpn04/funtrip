import { Pool } from "pg";

const globalForDb = globalThis as unknown as {
  postgresPool?: Pool;
};

export const db = globalForDb.postgresPool ?? new Pool();

if (process.env.NODE_ENV !== "production") {
  globalForDb.postgresPool = db;
}
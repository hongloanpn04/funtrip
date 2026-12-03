import {Pool} from 'pg';

const globalForDb = globalThis as unknown as {postgresPool?:Pool};
const connectionString = process.env.DATABASE_URL?.trim();

// Render can provide one database URL; local development can keep using PG* variables.
export const db = globalForDb.postgresPool ?? new Pool({
  ...(connectionString ? {connectionString} : {}),
  connectionTimeoutMillis: 10000
});

if (process.env.NODE_ENV !== 'production') {
  globalForDb.postgresPool = db;
}

// Apply schema changes only. Never seed data, reset passwords or create administrator accounts.
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';

const require=createRequire(import.meta.url);
const schemaUrl=new URL('../database/schema.sql',import.meta.url);
const lockSql="SELECT pg_advisory_lock(hashtext('funtrip:schema-migration'))";
const unlockSql="SELECT pg_advisory_unlock(hashtext('funtrip:schema-migration'))";

export async function migrateDatabase(client) {
  const schema=await fs.readFile(schemaUrl,'utf8');
  // Concurrent instances serialize the entire migration; schema.sql owns its BEGIN/COMMIT.
  await client.query(lockSql);
  try {
    await client.query(schema);
  } catch(error) {
    await client.query('ROLLBACK').catch(()=>{});
    throw error;
  } finally {
    await client.query(unlockSql);
  }
}

async function main() {
  require('@next/env').loadEnvConfig(process.cwd());
  const {Client}=require('pg');
  const connectionString=process.env.DATABASE_URL?.trim();
  const client=new Client({...(connectionString?{connectionString}:{}),connectionTimeoutMillis:30000});
  try {
    await client.connect();
    await migrateDatabase(client);
    console.log('Database schema is ready. No seed data or account changes were applied.');
  } finally {
    await client.end();
  }
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  main().catch(error=>{
    console.error('Database schema migration failed:',error.code??'',error.message);
    process.exitCode=1;
  });
}

import { db } from './db';
import { seedAllRoutes } from './route-seed.mjs';

// The production database (e.g. on Render) is never seeded by hand, so the server fills in
// routes between every pair of stations and keeps ~30 days of trips scheduled ahead.
// Set AUTO_SEED_ROUTES=0 to turn this off.
async function runOnce() {
  const client = await db.connect();
  try {
    const added = await seedAllRoutes(client);
    if (added && (added.routes || added.trips)) {
      console.log(`[route-seed] Added ${added.routes} routes, ${added.fares} fares, ${added.vehicles} vehicles, ${added.drivers} drivers, ${added.trips} trips.`);
    }
  } catch (error) {
    console.error('[route-seed] Failed:', error);
  } finally {
    client.release();
  }
}

export function startRouteSeedWorker() {
  if (process.env.AUTO_SEED_ROUTES === '0') return;
  const g = globalThis as unknown as { routeSeedWorker?: boolean };
  if (g.routeSeedWorker) return;
  g.routeSeedWorker = true;
  void runOnce();
  setInterval(() => void runOnce(), 24 * 60 * 60 * 1000).unref();
}

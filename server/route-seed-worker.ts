import { db } from './db';
import { seedAllRoutes } from './route-seed.mjs';
import { applyRouteData } from './route-data.mjs';
import routeData from '../database/routes.json';

// The production database (e.g. on Render) is never seeded by hand, so the server loads the
// routes and fares from database/routes.json (whenever that file changes), then fills in routes
// between every remaining pair of stations and keeps ~30 days of trips scheduled ahead.
// Set AUTO_SEED_ROUTES=0 to turn this off.
async function runOnce() {
  const client = await db.connect();
  try {
    const loaded = await applyRouteData(client, routeData);
    if (loaded) {
      console.log(`[route-seed] routes.json: added ${loaded.routes} routes and ${loaded.fares} fares, updated ${loaded.updatedRoutes} routes and ${loaded.updatedFares} fares.`);
    }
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

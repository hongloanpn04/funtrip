import { ONLINE_SALES_CLOSE_MINUTES } from './booking-cutoff';
import { journeyTime } from './round-trip';
import { matchesRouteSearch, normalizeRouteSearch } from './route-search';

interface StationTrip {
  from: string;
  to: string;
  departAt: string;
  availableSeats: number;
}

// The catalogue already excludes inactive trips, routes, vehicles and missing fares.
// Check seats and the sales deadline again so an ageing catalogue cannot offer a closed trip.
export function availableStationChoices(
  trips: StationTrip[], requestedFrom: string, requestedTo: string, now = Date.now(),
) {
  const deadline = now + ONLINE_SALES_CLOSE_MINUTES * 60_000;
  const openTrips = trips.filter(trip => trip.from && trip.to
    && normalizeRouteSearch(trip.from) !== normalizeRouteSearch(trip.to)
    && trip.availableSeats > 0 && journeyTime(trip.departAt) > deadline);
  const unique = (stations: string[]) => [...new Set(stations)].sort((a, b) => a.localeCompare(b, 'vi'));
  function resolve(stations: string[], requested: string) {
    if (!requested.trim()) return '';
    const exact = stations.find(station => normalizeRouteSearch(station) === normalizeRouteSearch(requested));
    if (exact) return exact;
    // Keep city links working when they identify exactly one available station.
    const matches = stations.filter(station => matchesRouteSearch(station, requested));
    return matches.length === 1 ? matches[0] : '';
  }
  const origins = unique(openTrips.map(trip => trip.from));
  const from = resolve(origins, requestedFrom);
  const destinations = unique(openTrips.filter(trip => !from || trip.from === from).map(trip => trip.to));
  const to = resolve(destinations, requestedTo);
  return { origins, destinations, from, to };
}

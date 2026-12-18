type SearchableTrip = { id: string; from: string; to: string; type: string; plate: string };

const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();

export const exchangeRouteKey = (trip: Pick<SearchableTrip, 'from' | 'to'>) => JSON.stringify([trip.from, trip.to]);

// Match every search word, regardless of accents or case, across the trip's visible fields.
export function filterExchangeTrips<T extends SearchableTrip>(trips: readonly T[], query: string): T[] {
  const words = normalize(query).trim().split(/\s+/).filter(Boolean);
  return trips.filter(trip => {
    const text = normalize([trip.id, trip.from, trip.to, trip.type, trip.plate].join(' '));
    return words.every(word => text.includes(word));
  });
}

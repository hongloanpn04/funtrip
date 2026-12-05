export function normalizeRouteSearch(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/\s+/g, ' ').trim();
}

export function matchesRouteSearch(station: string, query: string) {
  return normalizeRouteSearch(station).includes(normalizeRouteSearch(query));
}

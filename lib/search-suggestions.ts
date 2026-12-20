export const normalizeSearch = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();

export function matchesSearch(value: string, query: string) {
  const haystack = normalizeSearch(value);
  return normalizeSearch(query).trim().split(/\s+/).filter(Boolean).every(word => haystack.includes(word));
}

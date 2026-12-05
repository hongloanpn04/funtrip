export const WEEKEND_SURCHARGE = 'Cuối tuần';

export function isWeekendSurcharge(kind: string) {
  return kind.trim().toLowerCase() === WEEKEND_SURCHARGE.toLowerCase();
}

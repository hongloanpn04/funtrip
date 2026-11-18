export type TabKey = 'routes' | 'trips' | 'drivers' | 'vehicles';
export type Row = { id: string; [key: string]: string };
export type Data = Record<TabKey, Row[]>;

export function seatCodesByFloor(capacity: number, floors: number) {
  const perFloor = Math.ceil(capacity / floors);
  return Array.from({ length: floors }, (_, floor) => {
    const prefix = floors > 1 ? (floor === 0 ? 'A' : 'B') : '';
    const count = Math.min(perFloor, capacity - floor * perFloor);
    return Array.from({ length: count }, (_, index) => prefix + String(index + 1).padStart(2, '0'));
  });
}

export function seatsForTrip(data: Data, tripId: string) {
  const trip = data.trips.find(({ id }) => id === tripId);
  const vehicle = data.vehicles.find(({ id }) => id === trip?.vehicle);
  return vehicle ? seatCodesByFloor(Number(vehicle.capacity), Number(vehicle.floors)).flat() : [];
}

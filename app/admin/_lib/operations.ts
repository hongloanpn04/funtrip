export type TabKey = 'routes' | 'trips' | 'drivers' | 'vehicles' | 'seats';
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
  const seatMap = data.seats.find(({ id }) => id === vehicle?.seatmap);
  return seatMap ? seatCodesByFloor(Number(seatMap.capacity), Number(seatMap.floors)).flat() : [];
}

export const initialData: Data = {
  routes: [
    { id: "T001", name: "TP.HCM - Đà Lạt", from: "TP. Hồ Chí Minh", to: "Đà Lạt", distance: "300", duration: "360", status: "Đang hoạt động" },
    { id: "T002", name: "TP.HCM - Vũng Tàu", from: "TP. Hồ Chí Minh", to: "Vũng Tàu", distance: "100", duration: "150", status: "Đang hoạt động" },
    { id: "T003", name: "TP.HCM - Nha Trang", from: "TP. Hồ Chí Minh", to: "Nha Trang", distance: "430", duration: "570", status: "Đang hoạt động" },
  ],
  seats: [
    { id: "SG001", name: "Limousine 34 chỗ", type: "Limousine", capacity: "34", floors: "1", status: "Đang sử dụng" },
    { id: "SG002", name: "Giường nằm 40 chỗ", type: "Giường nằm", capacity: "40", floors: "2", status: "Đang sử dụng" },
    { id: "SG003", name: "Ghế ngồi 45 chỗ", type: "Ghế ngồi", capacity: "45", floors: "1", status: "Đang sử dụng" },
  ],
  vehicles: [
    { id: "X001", plate: "51B-123.45", type: "Limousine", seatmap: "SG001", capacity: "34", status: "Sẵn sàng" },
    { id: "X002", plate: "51B-678.90", type: "Giường nằm", seatmap: "SG002", capacity: "40", status: "Sẵn sàng" },
    { id: "X003", plate: "50H-456.78", type: "Giường nằm", seatmap: "SG002", capacity: "40", status: "Sẵn sàng" },
    { id: "X004", plate: "51F-222.33", type: "Ghế ngồi", seatmap: "SG003", capacity: "45", status: "Bảo trì" },
  ],
  drivers: [
    { id: "TX001", name: "Nguyễn Văn An", phone: "0901234567", license: "E", status: "Đang hoạt động" },
    { id: "TX002", name: "Trần Minh Bình", phone: "0912345678", license: "E", status: "Đang hoạt động" },
    { id: "TX003", name: "Lê Hoàng Nam", phone: "0987654321", license: "E", status: "Đang hoạt động" },
    { id: "TX004", name: "Phạm Quốc Huy", phone: "0933445566", license: "D", status: "Đang hoạt động" },
  ],
  trips: [
    { id: "CX001", route: "T001", vehicle: "X001", driver: "TX001", depart: "2026-11-01T08:00", arrive: "2026-11-01T14:00", tickets: "12", status: "Đã lên lịch" },
    { id: "CX002", route: "T002", vehicle: "X002", driver: "TX002", depart: "2026-11-01T09:00", arrive: "2026-11-01T11:30", tickets: "0", status: "Đã lên lịch" },
    { id: "CX003", route: "T003", vehicle: "X003", driver: "TX003", depart: "2026-11-02T20:00", arrive: "2026-11-03T05:30", tickets: "5", status: "Đã lên lịch" },
  ],
};

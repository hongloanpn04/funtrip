// ===== Kiểu dữ liệu vận hành =====

// Các nhóm dữ liệu vận hành (cũng là các tab trong trang "Lịch trình và phương tiện").
export type TabKey = 'routes' | 'trips' | 'drivers' | 'vehicles';

// Một dòng dữ liệu. Ngoài `id`, các cột còn lại thay đổi theo từng nhóm
// (ví dụ xe có capacity, floors...), nên lưu dạng khóa - giá trị đều là chuỗi.
export interface Row {
  id: string;
  [key: string]: string;
}

// Toàn bộ dữ liệu vận hành, mỗi nhóm là một danh sách dòng.
export interface Data {
  routes: Row[];   // tuyến đường
  trips: Row[];    // chuyến xe
  drivers: Row[];  // tài xế
  vehicles: Row[]; // phương tiện
}

// ===== Sơ đồ ghế =====

// Tạo mã ghế cho từng tầng của xe.
// - Ghế được chia đều cho các tầng (làm tròn lên), tầng cuối nhận phần còn lại.
// - Xe 1 tầng: mã ghế không có tiền tố, ví dụ '01', '02'...
// - Xe 2 tầng: tầng dưới có tiền tố 'A', tầng trên có tiền tố 'B', ví dụ 'A01', 'B01'.
// Kết quả là mảng theo tầng, ví dụ xe 4 ghế 2 tầng: [['A01', 'A02'], ['B01', 'B02']].
export function seatCodesByFloor(capacity: number, floors: number): string[][] {
  const perFloor = Math.ceil(capacity / floors); // số ghế tối đa mỗi tầng
  const result: string[][] = [];

  for (let floor = 0; floor < floors; floor++) {
    // Tiền tố mã ghế của tầng này.
    let prefix = '';
    if (floors > 1) {
      if (floor === 0) {
        prefix = 'A';
      } else {
        prefix = 'B';
      }
    }

    // Số ghế thực tế của tầng này (tầng cuối có thể ít hơn perFloor).
    const count = Math.min(perFloor, capacity - floor * perFloor);

    const seats: string[] = [];
    for (let index = 0; index < count; index++) {
      seats.push(prefix + String(index + 1).padStart(2, '0'));
    }
    result.push(seats);
  }

  return result;
}

// Keep the middle berth occupied and the final row full; put any short row at the front.
export function seatPosition(index: number, count: number): {row:number;col:1|2|3} {
  // Chia phần dư một ghế thành hai hàng hai ghế, tránh một hàng đứng lẻ.
  if (count > 1 && count % 3 === 1) {
    if (index < 4) return {row:Math.floor(index/2)+1,col:(index%2+1) as 1|2};
    const remaining = index-4;
    return {row:Math.floor(remaining/3)+3,col:(remaining%3+1) as 1|2|3};
  }
  const front = count % 3;
  if (index < front) return {row:1,col:front===1?2:(index+1) as 1|2};
  const remaining = index-front;
  return {row:Math.floor(remaining/3)+1+(front?1:0),col:(remaining%3+1) as 1|2|3};
}

// Danh sách mã ghế (gộp tất cả các tầng) của một chuyến.
// Trả về mảng rỗng nếu không tìm thấy chuyến hoặc xe của chuyến.
export function seatsForTrip(data: Data, tripId: string): string[] {
  const trip = data.trips.find((item) => item.id === tripId);
  const vehicle = data.vehicles.find((item) => item.id === trip?.vehicle);

  if (!vehicle) {
    return [];
  }

  return seatCodesByFloor(Number(vehicle.capacity), Number(vehicle.floors)).flat();
}

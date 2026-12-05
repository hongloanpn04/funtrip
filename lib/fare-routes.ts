export function farePairKey(from: string, to: string) {
  return JSON.stringify([from.trim().toLowerCase(), to.trim().toLowerCase()].sort());
}

export const duplicateBaseFareMessage = 'Cặp bến này đã có giá cho loại xe đã chọn (áp dụng cả hai chiều). Vui lòng sửa cấu hình hiện có.';

export function duplicateRouteMessage(id: string) {
  return `Điểm đi và điểm đến theo chiều này đã có ở tuyến ${id}. Vui lòng dùng hoặc sửa tuyến đã có.`;
}
export function routeDirectionKey(from: string, to: string) {
  return JSON.stringify([from.trim().toLowerCase(), to.trim().toLowerCase()]);
}

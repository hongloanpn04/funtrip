export const personNameKey = (name: string) => name.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('vi');

export function contactForPhone(phone: string, accounts: { name: string; phone: string }[], tickets: { name: string; phone: string }[]) {
  const account = accounts.find(item => item.phone === phone);
  if (account) return { name: account.name };
  const names = new Map(tickets.filter(item => item.phone === phone).map(item => [personNameKey(item.name), item.name]));
  if (names.size > 1) return { error: 'Số điện thoại này đang có nhiều tên khác nhau. Vui lòng sửa dữ liệu khách hàng trước khi đặt thêm vé.' };
  return { name: names.values().next().value as string | undefined };
}

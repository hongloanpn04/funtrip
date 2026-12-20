import type { PoolClient } from 'pg';
import { contactForPhone, personNameKey } from '@/lib/customer-contact';
import { ApiError } from './http';

export async function lockContactPhone(client: PoolClient, phone: string) {
  // Ticket issuance already holds this lock. Take it before phone/account locks in every contact writer.
  await client.query('LOCK TABLE public.ve IN SHARE ROW EXCLUSIVE MODE');
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,73))', [phone]);
}

export async function syncAccountPhone(client: PoolClient, accountId: string, previous: { phone: string; name: string }, phone: string) {
  if (previous.phone === phone) return;
  // A phone on another customer's booking is only a contact typed by that customer: leave it alone.
  await client.query(`UPDATE public.ve SET so_dien_thoai=$2
    WHERE (so_dien_thoai=$3 AND (ma_khach_hang=$1 OR ma_khach_hang IS NULL)) OR (ma_khach_hang=$1
      AND lower(regexp_replace(btrim(ten_hanh_khach),'[[:space:]]+',' ','g'))=$4)`,
    [accountId, phone, previous.phone, personNameKey(previous.name)]);
}

// Only tickets issued by an administrator (no customer account) and still in use tie a phone to a name.
// Customers may type any passenger contact, so their bookings must never reserve someone else's phone.
const guestTicketSql = "ma_khach_hang IS NULL AND trang_thai<>'Đã hủy'";

export async function assertAccountPhone(client: PoolClient, phone: string, name: string, accountId: string) {
  const owners = await client.query('SELECT ma_tai_khoan FROM public.tai_khoan WHERE so_dien_thoai=$1', [phone]);
  if (owners.rows.some(row => row.ma_tai_khoan !== accountId)) throw new ApiError('Số điện thoại đã được tài khoản khác sử dụng, kể cả tài khoản quản trị viên.', 409);
  if (owners.rowCount) return; // The same account may correct its own name without rewriting historical tickets.
  const history = (await client.query(`SELECT DISTINCT ten_hanh_khach AS name FROM public.ve WHERE so_dien_thoai=$1 AND ${guestTicketSql}`, [phone])).rows;
  if (history.some(item => personNameKey(item.name) !== personNameKey(name))) throw new ApiError('Số điện thoại đã được người khác sử dụng trên vé. Vui lòng dùng số điện thoại riêng của bạn.', 409);
}

// Tickets issued by an administrator keep one name per phone; customer bookings do not use this rule.
export async function ticketContactName(client: PoolClient, phone: string, name: string) {
  await lockContactPhone(client, phone);
  const accounts = (await client.query('SELECT ho_ten AS name,so_dien_thoai AS phone FROM public.tai_khoan WHERE so_dien_thoai=$1', [phone])).rows;
  const tickets = accounts.length ? [] : (await client.query(`SELECT DISTINCT ten_hanh_khach AS name,so_dien_thoai AS phone FROM public.ve WHERE so_dien_thoai=$1 AND ${guestTicketSql} ORDER BY ten_hanh_khach`, [phone])).rows;
  const contact = contactForPhone(phone, accounts, tickets);
  if (contact.error) throw new ApiError(contact.error, 409);
  if (contact.name && personNameKey(contact.name) !== personNameKey(name)) throw new ApiError('Số điện thoại đã gắn với một người khác. Vui lòng dùng đúng thông tin đã có hoặc nhập số điện thoại khác.', 409);
  return contact.name ?? name;
}

import type { PoolClient } from 'pg';
import { contactForPhone, personNameKey } from '@/lib/customer-contact';
import { ApiError } from './http';

export async function lockContactPhone(client: PoolClient, phone: string) {
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,73))', [phone]);
}

export async function assertAccountPhone(client: PoolClient, phone: string, name: string, accountId: string) {
  const owners = await client.query('SELECT ma_tai_khoan FROM public.tai_khoan WHERE so_dien_thoai=$1', [phone]);
  if (owners.rows.some(row => row.ma_tai_khoan !== accountId)) throw new ApiError('Số điện thoại đã được tài khoản khác sử dụng, kể cả tài khoản quản trị viên.', 409);
  if (owners.rowCount) return; // The same account may correct its own name without rewriting historical tickets.
  const history = (await client.query('SELECT DISTINCT ten_hanh_khach AS name FROM public.ve WHERE so_dien_thoai=$1 AND ma_khach_hang IS DISTINCT FROM $2', [phone, accountId])).rows;
  if (history.some(item => personNameKey(item.name) !== personNameKey(name))) throw new ApiError('Số điện thoại đã được người khác sử dụng trên vé. Vui lòng dùng số điện thoại riêng của bạn.', 409);
}

export async function ticketContactName(client: PoolClient, phone: string, name: string) {
  await lockContactPhone(client, phone);
  const accounts = (await client.query('SELECT ho_ten AS name,so_dien_thoai AS phone FROM public.tai_khoan WHERE so_dien_thoai=$1', [phone])).rows;
  const tickets = accounts.length ? [] : (await client.query('SELECT DISTINCT ten_hanh_khach AS name,so_dien_thoai AS phone FROM public.ve WHERE so_dien_thoai=$1 ORDER BY ten_hanh_khach', [phone])).rows;
  const contact = contactForPhone(phone, accounts, tickets);
  if (contact.error) throw new ApiError(contact.error, 409);
  if (contact.name && personNameKey(contact.name) !== personNameKey(name)) throw new ApiError('Số điện thoại đã gắn với một người khác. Vui lòng dùng đúng thông tin đã có hoặc nhập số điện thoại khác.', 409);
  return contact.name ?? name;
}

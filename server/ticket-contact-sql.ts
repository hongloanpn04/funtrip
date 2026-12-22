// Account details are authoritative. Only pre-migration tickets without an owner use the archive.
export function ticketContactSql(alias: string, field: 'ten_hanh_khach' | 'so_dien_thoai') {
  return `(SELECT contact.${field} FROM public.lien_he_ve contact WHERE contact.ma_ve=${alias}.ma_ve)`;
}

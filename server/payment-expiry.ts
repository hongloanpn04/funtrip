import { db } from './db';

// Update and audit together; concurrent workers only cancel each ticket once.
export async function expireUnpaidTickets() {
  await db.query(`
    WITH due AS (
      SELECT v.ma_ve
      FROM public.ve v LEFT JOIN public.thanh_toan p ON p.ma_ve=v.ma_ve
      WHERE v.trang_thai='Chờ thanh toán'
        AND (
          (p.id IS NOT NULL AND p.trang_thai<>'Đã thanh toán'
            AND p.tao_luc + interval '10 minutes' <= clock_timestamp())
          -- A pending ticket without a payment record (e.g. an admin booking whose QR was never opened)
          -- must not hold its seat forever: count 10 minutes from the booking itself.
          OR (p.id IS NULL AND EXISTS (
            SELECT 1 FROM public.nhat_ky_ve n WHERE n.ma_ve=v.ma_ve
              AND n.hanh_dong IN ('Khách hàng đặt vé','Quản trị viên đặt vé')
              AND n.thoi_diem + interval '10 minutes' <= clock_timestamp()))
        )
      ORDER BY v.ma_ve FOR UPDATE OF v SKIP LOCKED
    ), canceled AS (
      UPDATE public.ve v SET trang_thai='Đã hủy',
        ghi_chu=concat_ws(E'\n',nullif(v.ghi_chu,''),'Tự động hủy: quá 10 phút thanh toán.')
      FROM due WHERE v.ma_ve=due.ma_ve AND v.trang_thai='Chờ thanh toán'
      RETURNING v.ma_ve
    )
    INSERT INTO public.nhat_ky_ve(ma_ve,hanh_dong)
    SELECT ma_ve,'Tự động hủy vé do hết 10 phút thanh toán' FROM canceled
  `);
  // An exchange waiting for its price difference releases the held seat after 10 minutes;
  // the original ticket stays valid.
  await db.query(`
    WITH due AS (
      SELECT d.id FROM public.doi_ve d
      WHERE d.trang_thai='Chờ thanh toán' AND d.tao_luc + interval '10 minutes' <= clock_timestamp()
      ORDER BY d.id FOR UPDATE SKIP LOCKED
    ), expired AS (
      UPDATE public.doi_ve d SET trang_thai='Hết hạn' FROM due WHERE d.id=due.id RETURNING d.ma_ve_moi,d.ma_ve_cu
    ), released AS (
      UPDATE public.ve v SET trang_thai='Đã hủy',
        ghi_chu=concat_ws(E'\n',nullif(v.ghi_chu,''),'Tự động hủy: quá 10 phút thanh toán chênh lệch đổi vé.')
      FROM expired WHERE v.ma_ve=expired.ma_ve_moi AND v.trang_thai='Chờ thanh toán'
      RETURNING v.ma_ve
    )
    INSERT INTO public.nhat_ky_ve(ma_ve,hanh_dong)
    SELECT ma_ve,'Tự động hủy yêu cầu đổi vé do hết 10 phút thanh toán chênh lệch' FROM released
    UNION ALL SELECT ma_ve_cu,'Yêu cầu đổi vé hết hạn · vé giữ nguyên' FROM expired
  `);
}

const worker = globalThis as unknown as { paymentExpiryTimer?: ReturnType<typeof setInterval> };
export function startPaymentExpiryWorker() {
  if (worker.paymentExpiryTimer) return;
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try { await expireUnpaidTickets(); }
    catch { console.error('Không thể kiểm tra vé hết hạn thanh toán.'); }
    finally { running = false; }
  };
  void tick();
  worker.paymentExpiryTimer = setInterval(() => void tick(), 1000);
  worker.paymentExpiryTimer.unref();
}

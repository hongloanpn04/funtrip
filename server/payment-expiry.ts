import { db } from './db';

// Update and audit together; concurrent workers only cancel each ticket once.
export async function expireUnpaidTickets() {
  await db.query(`
    WITH due AS (
      SELECT v.ma_ve
      FROM public.ve v JOIN public.thanh_toan p ON p.ma_ve=v.ma_ve
      WHERE v.trang_thai='Chờ thanh toán'
        AND p.trang_thai<>'Đã thanh toán'
        AND p.tao_luc + interval '10 minutes' <= clock_timestamp()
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

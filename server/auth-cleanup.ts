import { db } from './db';

// Expired sessions, reset codes and old sign-in attempts are never read again; remove them hourly.
export async function cleanupAuthRecords() {
  await db.query('DELETE FROM public.phien_dang_nhap WHERE het_han<=clock_timestamp()');
  await db.query("DELETE FROM public.thu_dang_nhap WHERE thoi_diem<clock_timestamp()-interval '1 day'");
  // Mã OTP đăng ký đã hết hạn quá 1 ngày thì xóa.
  await db.query("DELETE FROM public.otp_dang_ky WHERE greatest(het_han,coalesce(token_het_han,het_han))<clock_timestamp()-interval '1 day'");
}

const worker = globalThis as unknown as { authCleanupTimer?: ReturnType<typeof setInterval> };
export function startAuthCleanupWorker() {
  if (worker.authCleanupTimer) return;
  const tick = () => cleanupAuthRecords().catch(() => console.error('Không thể dọn phiên đăng nhập hết hạn.'));
  void tick();
  worker.authCleanupTimer = setInterval(tick, 3600000);
  worker.authCleanupTimer.unref();
}

'use client';

import { useEffect, useState } from 'react';

// Use the server's expiry time; delayed/background tabs must not extend the OTP lifetime.
export default function OtpCountdown({ expiresAt }: { expiresAt: string }) {
  const [now, setNow] = useState(() => Date.now());
  const deadline = Date.parse(expiresAt);
  useEffect(() => {
    const update = () => setNow(Date.now());
    const timer = setInterval(update, 1000);
    window.addEventListener('focus', update);
    document.addEventListener('visibilitychange', update);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', update);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);
  if (!Number.isFinite(deadline)) return null;
  const seconds = Math.max(0, Math.ceil((deadline - now) / 1000));
  return seconds > 0
    ? <p role="timer" aria-live="off" style={{ margin: 0, color: '#526683', fontVariantNumeric: 'tabular-nums' }}>Mã còn hiệu lực: <strong>{seconds} giây</strong></p>
    : <p role="status" style={{ margin: 0, color: '#be123c' }}>Mã đã hết hạn. Vui lòng gửi mã mới.</p>;
}
